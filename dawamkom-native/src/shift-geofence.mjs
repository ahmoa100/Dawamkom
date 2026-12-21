const monitorKey = 'dawamkom:shift-geofence:v1';
const consentKey = scope => monitorKey + ':consent-version:' + scope;
const promptKey = scope => monitorKey + ':disclosure-version:' + scope;

export function shiftGeofenceScope(origin, prefix, staffId) {
  return prefix && staffId ? JSON.stringify([origin, prefix, String(staffId)]) : null;
}

export function validShiftFence(fence, prefix, staffId) {
  return Boolean(fence && typeof fence.id === 'string' && fence.id &&
    '/company/' + fence.workspaceId === prefix && String(fence.employeeId) === String(staffId) &&
    Number.isFinite(fence.latitude) && Math.abs(fence.latitude) <= 90 &&
    Number.isFinite(fence.longitude) && Math.abs(fence.longitude) <= 180 &&
    Number.isFinite(fence.radius) && fence.radius > 0 && Number.isFinite(fence.endsAt));
}

function coverageEvent(monitor) {
  if (!monitor.registrationSettled && monitor.registeredAt) return {kind: 'registered', observedAt: monitor.registeredAt};
  if (monitor.registrationAccepted && !monitor.unavailableSettled && monitor.unavailableAt) {
    return {kind: 'unavailable', observedAt: monitor.unavailableAt};
  }
  return null;
}

export function createShiftGeofence({storage, platform, send, uuid, now = Date.now}) {
  let writes = Promise.resolve();
  let delivery;
  let coverageDelivery;
  const serialize = job => {
    const result = writes.then(job);
    writes = result.catch(() => {});
    return result;
  };
  const read = async () => {
    const raw = await storage.getItem(monitorKey);
    try { return JSON.parse(raw); } catch { return null; }
  };
  const save = monitor => storage.setItem(monitorKey, JSON.stringify(monitor));
  const hasConsent = async (scope, version) => Boolean(version) && await storage.getItem(consentKey(scope)) === version;
  const expired = monitor => now() + monitor.clockOffset >= monitor.endsAt;
  const teardown = async () => {
    delivery?.controller.abort();
    coverageDelivery?.controller.abort();
    await storage.removeItem(monitorKey);
    await platform.stop();
  };

  async function deliver() {
    const job = await serialize(async () => {
      const monitor = await read();
      if (!monitor?.pending || delivery || expired(monitor) || !await hasConsent(monitor.scope, monitor.consentVersion)) return null;
      delivery = {monitor, controller: new AbortController()};
      return delivery;
    });
    if (!job) return;
    const {monitor, controller} = job;
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const result = await send(monitor.prefix, {id: monitor.id, observedAt: monitor.pending}, controller.signal);
      if (result.ok || result.status === 400) {
        await serialize(async () => {
          const latest = await read();
          if (latest?.registration === monitor.registration) await save({...latest, pending: null, reported: true});
        });
      }
    } finally {
      clearTimeout(timeout);
      if (delivery === job) delivery = null;
    }
  }

  async function deliverCoverage() {
    const job = await serialize(async () => {
      const monitor = await read();
      if (!monitor || coverageDelivery || expired(monitor) || !await hasConsent(monitor.scope, monitor.consentVersion)) return null;
      const event = coverageEvent(monitor);
      if (!event) return null;
      coverageDelivery = {monitor, event, controller: new AbortController()};
      return coverageDelivery;
    });
    if (!job) return;
    const {monitor, event, controller} = job;
    const timeout = setTimeout(() => controller.abort(), 6000);
    let advance = false;
    try {
      const result = await send(monitor.prefix, {id: monitor.id, ...event}, controller.signal);
      if (!result.ok && result.status !== 400) return;
      await serialize(async () => {
        const latest = await read();
        if (latest?.scope !== monitor.scope || latest.id !== monitor.id) return;
        const registered = event.kind === 'registered';
        const accepted = result.ok && result.accepted !== false;
        await save({...latest, ...(registered ? {registrationSettled: true, registrationAccepted: accepted} : {unavailableSettled: true})});
        advance = registered && accepted && Boolean(latest.unavailableAt);
      });
    } finally {
      clearTimeout(timeout);
      if (coverageDelivery === job) coverageDelivery = null;
    }
    if (advance) await deliverCoverage();
  }

  async function pauseForPermission(monitor, optedIn) {
    if (!monitor?.registeredAt || monitor.reported || monitor.pending) {
      if (monitor) await teardown();
      return {optedIn, status: 'permission'};
    }
    if (!monitor.unavailableAt) {
      monitor = {...monitor, unavailableAt: now() + monitor.clockOffset, inside: false, registration: null};
      await save(monitor);
    } else if (monitor.registration) {
      monitor = {...monitor, inside: false, registration: null};
      await save(monitor);
    }
    await platform.stop().catch(() => {});
    return {optedIn, status: 'permission', coveragePending: Boolean(coverageEvent(monitor)), expiresAt: monitor.endsAt - monitor.clockOffset};
  }

  return {
    consent(scope, version, isCurrent) {
      return serialize(async () => { if (version && isCurrent()) await storage.setItem(consentKey(scope), version); });
    },
    claimDisclosure(scope, version, isCurrent) {
      return serialize(async () => {
        if (!scope || !version || !isCurrent() || await hasConsent(scope, version) || await storage.getItem(promptKey(scope)) === version || !isCurrent()) return false;
        await storage.setItem(promptKey(scope), version);
        return true;
      });
    },
    stop(scope) {
      return serialize(async () => { if (!scope || (await read())?.scope === scope) await teardown(); });
    },
    expire(scope) {
      return serialize(async () => {
        const monitor = await read();
        if (monitor?.scope === scope && expired(monitor)) await teardown();
      });
    },
    async reconcile({scope, prefix, staffId, enabled, consentVersion, fence, clockOffset, offline, checkoutPending, isCurrent}) {
      const state = await serialize(async () => {
        if (!isCurrent()) return null;
        let monitor = await read();
        if (monitor && (monitor.scope !== scope || expired(monitor) || checkoutPending || !offline && monitor.consentVersion !== consentVersion)) {
          await teardown();
          monitor = null;
        }
        const optedIn = await hasConsent(scope, offline ? monitor?.consentVersion : consentVersion);
        if (offline && optedIn && monitor) {
          const permitted = await platform.permitted();
          if (!isCurrent()) return null;
          if (permitted) return {optedIn, status: monitor.reported ? 'reported' : monitor.pending ? 'pending' : 'monitoring',
            expiresAt: monitor.endsAt - monitor.clockOffset};
          return pauseForPermission(monitor, optedIn);
        }
        if (!enabled || !optedIn || checkoutPending) {
          if (monitor) await teardown();
          return {optedIn, status: !optedIn ? 'off' : enabled ? 'waiting' : 'unavailable'};
        }
        if (!validShiftFence(fence, prefix, staffId) || now() + clockOffset >= fence.endsAt) {
          if (monitor) await teardown();
          return {optedIn, status: await platform.permitted() ? 'waiting' : 'permission'};
        }
        if (!isCurrent()) return null;
        const boundary = JSON.stringify([fence.latitude, fence.longitude, fence.radius]);
        if (monitor?.id !== fence.id || monitor.boundary !== boundary) {
          if (monitor) await teardown();
          monitor = null;
        }
        const effectiveOffset = monitor && Math.abs(monitor.clockOffset - clockOffset) <= 5000 ? monitor.clockOffset : clockOffset;
        const expiresAt = fence.endsAt - effectiveOffset;
        const coveragePending = monitor && Boolean(coverageEvent(monitor));
        if (monitor?.reported) return {optedIn, status: 'reported', expiresAt, coveragePending};
        const permitted = await platform.permitted();
        if (!isCurrent()) return null;
        if (!permitted) return pauseForPermission(monitor, optedIn);
        if (monitor?.pending) return {optedIn, status: 'pending', expiresAt, coveragePending};
        if (monitor && await platform.started()) {
          if (monitor.endsAt !== fence.endsAt || monitor.clockOffset !== effectiveOffset) {
            await save({...monitor, clockOffset: effectiveOffset, endsAt: fence.endsAt});
          }
          return {optedIn, status: 'monitoring', expiresAt, coveragePending};
        }
        const registration = uuid();
        await save({...monitor, scope, prefix, id: fence.id, consentVersion, endsAt: fence.endsAt, clockOffset: effectiveOffset, boundary, registration, inside: false});
        try {
          await platform.start({identifier: registration, latitude: fence.latitude, longitude: fence.longitude,
            radius: fence.radius, notifyOnEnter: true, notifyOnExit: true});
        } catch {
          await teardown().catch(() => {});
          return {optedIn, status: 'error'};
        }
        return {optedIn, status: 'monitoring', expiresAt, coveragePending};
      });
      if (!offline && isCurrent()) {
        if (state?.status === 'pending') void deliver().catch(() => {});
        if (state?.coveragePending) void deliverCoverage().catch(() => {});
      }
      return state;
    },
    async observe(identifier, transition) {
      const events = await serialize(async () => {
        const monitor = await read();
        if (!monitor) {
          await platform.stop().catch(() => {});
          return false;
        }
        if (identifier !== monitor.registration) return false;
        if (expired(monitor) || !await hasConsent(monitor.scope, monitor.consentVersion)) {
          await teardown();
          return false;
        }
        if (monitor.reported) return false;
        if (monitor.pending) return {exit: true, coverage: Boolean(coverageEvent(monitor))};
        const observedAt = now() + monitor.clockOffset;
        const registeredAt = monitor.registeredAt ?? observedAt;
        const inside = monitor.inside || transition === 'enter';
        // Both native platforms can emit an initial outside state when registering a fence.
        const exit = transition === 'exit' && monitor.inside;
        const next = {...monitor, inside, registeredAt, ...(exit && {pending: observedAt})};
        if (registeredAt !== monitor.registeredAt || inside !== monitor.inside || exit) await save(next);
        if (exit) await platform.stop().catch(() => {});
        return {exit, coverage: Boolean(coverageEvent(next))};
      });
      if (events?.coverage || events?.exit) await Promise.all([
        events.coverage && deliverCoverage().catch(() => {}),
        events.exit && deliver(),
      ]);
    },
  };
}
