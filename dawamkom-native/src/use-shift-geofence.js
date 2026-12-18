import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import {origin} from '../api';
import {shiftGeofenceScope} from './shift-geofence.mjs';
import {geofenceSupported, requestShiftGeofencePermission, shiftGeofence} from './shift-geofence-task';

export function useShiftGeofence(workspace, session, currentAccount, checkoutPending, canPrompt) {
  const prefix = workspace?.prefix;
  const staffId = session?.staffId;
  const scope = shiftGeofenceScope(origin, prefix, staffId);
  const clockOffset = session?.clockOffset ?? 0;
  const fence = session?.shiftGeofence?.geofence;
  const consentVersion = typeof session?.shiftGeofence?.consentVersion === 'string' ? session.shiftGeofence.consentVersion : null;
  const offline = session?.offlineSnapshot === true;
  const enabled = geofenceSupported && Boolean(consentVersion) && session?.shiftGeofence?.enabled === true;
  const [view, setView] = useState(null);
  const [change, setChange] = useState(null);
  const [disclosure, setDisclosure] = useState(null);
  const disclosureId = enabled ? JSON.stringify([scope, consentVersion]) : null;
  const latest = useRef(null);
  latest.current = {scope, prefix, staffId, fence, clockOffset, enabled, consentVersion, disclosureId, offline, checkoutPending, canPrompt};
  const changeInFlight = useRef(null);

  const refresh = useCallback(async () => {
    const config = latest.current;
    const account = currentAccount.current;
    const isCurrent = () => config.scope && latest.current.scope === config.scope && latest.current.fence === config.fence &&
      latest.current.enabled === config.enabled && latest.current.consentVersion === config.consentVersion &&
      latest.current.checkoutPending === config.checkoutPending && currentAccount.current === account &&
      account && !account.invalid && !account.signingOut && account.staffId === config.staffId && account.prefix === config.prefix;
    if (!isCurrent() || !geofenceSupported || AppState.currentState !== 'active') return;
    try {
      const state = await shiftGeofence.reconcile({...config, isCurrent});
      if (state && isCurrent()) setView({scope: config.scope, consentVersion: config.consentVersion, ...state});
    } catch {
      if (isCurrent()) setView(previous => ({scope: config.scope, consentVersion: config.consentVersion,
        optedIn: previous?.scope === config.scope && previous.consentVersion === config.consentVersion && previous.optedIn, status: 'error'}));
    }
  }, [currentAccount]);

  const promptIfNew = useCallback(async () => {
    const {scope, consentVersion, disclosureId} = latest.current;
    const account = currentAccount.current;
    const isCurrent = () => disclosureId && latest.current.disclosureId === disclosureId && currentAccount.current === account &&
      account && !account.invalid && !account.signingOut;
    if (!isCurrent() || !latest.current.canPrompt || AppState.currentState !== 'active') return;
    try {
      if (await shiftGeofence.claimDisclosure(scope, consentVersion, () => isCurrent() && latest.current.canPrompt) && isCurrent()) {
        setDisclosure(disclosureId);
      }
    } catch { /* Settings can still open the disclosure. */ }
  }, [currentAccount]);

  useEffect(() => { void refresh(); }, [scope, enabled, consentVersion, offline, checkoutPending, session?.serverNow, refresh]);
  useEffect(() => { if (disclosureId && canPrompt) void promptIfNew(); }, [disclosureId, canPrompt, promptIfNew]);
  useEffect(() => {
    if (!scope || !geofenceSupported) return;
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') { void refresh(); void promptIfNew(); }
    });
    return () => listener.remove();
  }, [scope, refresh, promptIfNew]);
  const expiresAt = view?.scope === scope ? view.expiresAt : null;
  // The background task also enforces this deadline if the OS suspends the JS timer.
  useEffect(() => {
    if (!scope || !Number.isFinite(expiresAt)) return;
    const timer = setTimeout(() => {
      shiftGeofence.expire(scope).catch(() => {}).finally(refresh);
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [scope, expiresAt, refresh]);

  const enable = async () => {
    if (!scope || !enabled || changeInFlight.current) return;
    const account = currentAccount.current;
    const isCurrent = () => latest.current.disclosureId === disclosureId && currentAccount.current === account &&
      account && !account.invalid && !account.signingOut;
    changeInFlight.current = account;
    setChange(scope);
    try {
      await shiftGeofence.consent(scope, consentVersion, isCurrent);
      await requestShiftGeofencePermission(isCurrent);
      if (isCurrent()) await refresh();
    } catch {
      if (isCurrent()) setView(previous => ({scope, consentVersion, optedIn: previous?.scope === scope &&
        previous.consentVersion === consentVersion && previous.optedIn, status: 'error'}));
    } finally {
      changeInFlight.current = null;
      setChange(null);
    }
  };

  const currentView = view?.scope === scope && view.consentVersion === consentVersion ? view : {status: 'loading'};
  const openDisclosure = () => { if (disclosureId) setDisclosure(disclosureId); };
  const dismissDisclosure = () => setDisclosure(value => value === disclosureId ? null : value);
  return enabled || currentView.optedIn ? {...currentView, busy: change === scope, enable, openDisclosure, dismissDisclosure,
    showDisclosure: canPrompt && disclosureId !== null && disclosure === disclosureId} : null;
}
