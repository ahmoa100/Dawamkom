// Runs before styles paint. Appearance is a device preference, never a role permission.
(() => {
  const key = 'dawamkom-appearance';
  let current = 'dark';
  const normalize = value => value === 'medium' ? 'medium' : value === 'light' || value === 'white' ? 'light' : 'dark';
  try { current = normalize(localStorage.getItem(key)); } catch { /* Storage may be disabled. */ }
  function apply(value, persist = false) {
    current = normalize(value);
    const base = current === 'medium' ? 'light' : current;
    document.documentElement.dataset.theme = base;
    document.documentElement.dataset.appearance = current;
    document.documentElement.style.colorScheme = base;
    if (window.ReactNativeWebView) document.documentElement.dataset.dawamkomApp = 'true';
    // The native safe areas are outside the web page and need the same choice.
    try { window.ReactNativeWebView?.postMessage(JSON.stringify({type:'appearance',theme:base})); }
    catch { /* Browser and older app versions continue to use the web theme. */ }
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = current === 'medium' ? '#899e9c' : current === 'light' ? '#e8e5dc' : '#14282e';
    const colorScheme = document.querySelector('meta[name="color-scheme"]');
    if (colorScheme) colorScheme.content = base;
    for (const picker of document.querySelectorAll('[data-theme-picker]')) picker.value = current;
    for (const picker of document.querySelectorAll('[data-theme-segments]')) picker.dataset.selected = current;
    for (const option of document.querySelectorAll('[data-theme-option]')) option.checked = option.value === current;
    for (const toggle of document.querySelectorAll('[data-theme-toggle]')) toggle.setAttribute?.('aria-checked', String(base === 'light'));
    for (const toggle of document.querySelectorAll('[data-theme-switch]')) toggle.checked = base === 'light';
    for (const choice of document.querySelectorAll('[data-appearance-choice]')) choice.setAttribute('aria-pressed', String(choice.dataset.appearanceChoice === current));
    if (persist) { try { localStorage.setItem(key, current); } catch { /* Keep the choice for this page. */ } }
  }
  window.dawamkomTheme = { get: () => current, set: value => apply(value, true) };
  apply(current);
  document.addEventListener('DOMContentLoaded', () => apply(current));
  window.addEventListener('dawamkom-native-ready', () => apply(current));
  document.addEventListener('change', event => {
    if (event.target.matches?.('[data-theme-picker], [data-theme-option]')) apply(event.target.value, true);
    if (event.target.matches?.('[data-theme-switch]')) apply(event.target.checked ? 'light' : 'dark', true);
  });
  document.addEventListener('click', event => {
    const choice = event.target.closest?.('[data-appearance-choice]');
    if (choice) apply(choice.dataset.appearanceChoice, true);
  });
  window.addEventListener('storage', event => { if (event.key === key) apply(event.newValue); });
})();
