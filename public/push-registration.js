// Keep one token registration active per signed-in account or web session.
export function createPushRegistration({registrationTimeout = 45_000, logoutTimeout = 5_000} = {}) {
  let pending = Promise.resolve();
  let active;
  let token;
  let stopped = false;

  function register(send) {
    if (stopped) return Promise.resolve();
    pending = pending.then(async () => {
      if (stopped) return;
      const controller = new AbortController();
      active = controller;
      const timer = setTimeout(() => controller.abort(), registrationTimeout);
      const aborted = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve(), {once: true}));
      try {
        const registered = await Promise.race([send(controller.signal), aborted]);
        if (!controller.signal.aborted && registered) token = registered;
        return controller.signal.aborted ? undefined : registered;
      } catch {
        // A failed attempt leaves the last acknowledged token available for logout.
      } finally {
        clearTimeout(timer);
        active = undefined;
      }
    });
    return pending;
  }

  function cancel() {
    stopped = true;
    active?.abort();
  }

  async function stop() {
    stopped = true;
    const timer = setTimeout(cancel, logoutTimeout);
    try {
      await pending;
      return token;
    } finally {
      clearTimeout(timer);
    }
  }

  return {register, stop, cancel, resume: () => { stopped = false; }, get token() { return token; }};
}
