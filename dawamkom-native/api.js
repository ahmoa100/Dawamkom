import {reviewRequest} from './visual-review';
export const visualReview = process.env.EXPO_PUBLIC_DAWAMKOM_VISUAL_REVIEW === '1';
const origin = process.env.EXPO_PUBLIC_DAWAMKOM_ORIGIN || 'https://www.dawamkom.net';

export async function request(path, data) {
  if(visualReview) return reviewRequest(path,data);
  const response = await fetch(new URL(path, origin).href, {
    method: data === undefined ? 'GET' : 'POST',
    credentials: 'include',
    headers: data === undefined ? undefined : {'Content-Type': 'application/json'},
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('تعذّر الاتصال بدوامكم. حاول مرة أخرى.');
  }
  const result = await response.json();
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

export const employeeRequest = (workspace, action, data) => request(workspace.prefix + '/api/employee/' + action, data);
export async function fetchDocument(workspace, id) {
  if(visualReview) throw new Error('هذه المعاينة تستخدم مستندات وهمية.');
  const url = new URL(workspace.prefix + '/api/documents', origin);
  url.searchParams.set('id',id);
  const response = await fetch(url.href,{credentials:'include',redirect:'error'});
  const type = response.headers.get('content-type')?.split(';')[0];
  if (!response.ok || !['application/pdf','image/png','image/jpeg'].includes(type)) {
    throw new Error('تعذّر فتح المستند.');
  }
  return {type,bytes:new Uint8Array(await response.arrayBuffer())};
}
