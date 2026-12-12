import {employeeRequest} from '../api.js';

// The server creates or reuses the device request on ordinary, password-verified sign-in.
export async function loginOnDevice(workspace, email, password, confirmChange = false) {
  const credentials = {email, password};
  if (confirmChange === true) credentials.requestChange = true;
  const result = await employeeRequest(workspace, 'login', credentials);
  if (result.ok && result.approved) return {state: 'approved'};
  if (result.status === 202 && result.pending) return {state: 'pending'};
  if (result.status === 403 && result.changeRequired === true) {
    return {state: result.explicitChangeAllowed === true ? 'confirm' : 'unavailable'};
  }
  return {state: 'error', message: result.error};
}
