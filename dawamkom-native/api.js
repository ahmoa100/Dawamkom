export const origin = process.env.EXPO_PUBLIC_DAWAMKOM_ORIGIN || 'https://www.dawamkom.net';

export async function request(path, data, options = {}) {
  let response;
  try {
    response = await fetch(new URL(path, origin).href, {
      method: data === undefined ? 'GET' : 'POST', credentials: 'include', signal: options.signal,
      headers: data === undefined ? options.headers : {'Content-Type': 'application/json', ...options.headers},
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch (error) { throw Object.assign(new Error('تعذّر الاتصال بدوامكم. حاول مرة أخرى.'), {networkUnavailable: true, cause: error}); }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw Object.assign(new Error('تعذّر الاتصال بدوامكم. حاول مرة أخرى.'), {status: response.status});
  }
  let result;
  try { result = await response.json(); }
  catch (cause) { throw Object.assign(new Error('تعذّر الاتصال بدوامكم. حاول مرة أخرى.'), {status: response.status, cause}); }
  return {...result, ok: response.ok, status: response.status};
}

export async function employeeWorkspaces(email) {
  const result = await request('/api/workspace-lookup', {email});
  if (!result.ok) throw new Error(result.error || 'تعذّر العثور على المنشأة.');
  return (result.matches ?? []).flatMap(item => {
    const path = typeof item.url === 'string' && item.url.match(/^(\/company\/[a-f0-9-]{36})\/employee$/i);
    return item.role === 'employee' && path ? [{name: item.name, prefix: path[1]}] : [];
  });
}

export const employeeRequest = (workspace, action, data, options) => request(workspace.prefix + '/api/employee/' + action, data,
  action === 'session' && data === undefined ? {...options, headers: {...options?.headers, 'X-Dawamkom-Offline-Attendance': '1',
    'X-Dawamkom-Request-Sites': '1', 'X-Dawamkom-Shift-Geofence': '1'}} : options);
