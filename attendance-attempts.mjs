import {randomUUID} from 'node:crypto';

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export const validAttemptId = value => typeof value === 'string' && uuid.test(value);
const validObservationStages = new Set(['captured', 'queued', 'blocked', 'failed']);
const dayFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Riyadh',dateStyle:'short'});
const day = at => dayFormat.format(at);
const boundedText = (value, max) => typeof value === 'string' && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);

function timestamp(value) {
  const ms = typeof value === 'string' && /^\d{4}-\d\d-\d\dT.{5,35}(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : value;
  return Number.isSafeInteger(ms) && ms >= 0 && ms <= 253402289999999 ? ms : null;
}
function coordinates(body) {
  const within = (n, max) => Number.isFinite(n) && Math.abs(n) <= max;
  if (!within(body.latitude,90) || !within(body.longitude,180)) return {};
  const geo = {latitude:body.latitude, longitude:body.longitude};
  if (Number.isFinite(body.accuracy) && body.accuracy >= 0 && body.accuracy <= 1000000) geo.accuracy = body.accuracy;
  return geo;
}
function capturedDetails(body, device, at) {
  const tap = timestamp(body.capturedAt);
  return {kind:['in','out'].includes(body.kind) ? body.kind : 'unknown', capturedAt:tap??at, receivedAt:at,
    captureSource:tap === null ? 'server' : 'device', device,
    ...(body.platform && boundedText(body.platform,100) ? {platform:body.platform} : {}), ...coordinates(body)};
}
export const matchesAttemptActor = (body, staffId, companyId) =>
  (!Object.hasOwn(body,'companyId') || body.companyId === companyId) &&
  ['staffId','queuedStaffId'].every(field => !Object.hasOwn(body,field) || body[field] === staffId);
export function validateObservation(body) {
  if (!validAttemptId(body.attemptId) || !['in','out'].includes(body.kind) || !validObservationStages.has(body.stage) ||
      timestamp(body.capturedAt) === null || (body.observedAt != null && timestamp(body.observedAt) === null) ||
      (body.platform != null && !boundedText(body.platform,100)) || (body.reason != null && !boundedText(body.reason,320)))
    return 'Invalid punch observation.';
  const geo = coordinates(body);
  if (['latitude','longitude','accuracy'].some(key => body[key] != null && !Object.hasOwn(geo,key))) return 'Invalid observation coordinates.';
}

function baseRow(person, attemptId, entry) {
  return {id:randomUUID(),attemptId,staffId:person.id,staffName:person.nameAr||person.name,
    branchId:person.branchId??null,observations:[],...entry,date:day(entry.capturedAt),receivedDate:day(entry.receivedAt)};
}
export function recordObservation(previous, person, body, device, receivedAt) {
  if (previous?.observations.some(item => item.stage === body.stage)) return previous;
  const entry = capturedDetails(body,device,receivedAt);
  const observation = {...entry, stage:body.stage, observedAt:timestamp(body.observedAt)??entry.capturedAt, reason:body.reason?.trim()||''};
  const row = previous ?? {...baseRow(person,body.attemptId,entry),outcome:'observed',reason:''};
  const observations = [...row.observations,observation].sort((a,b)=>a.observedAt-b.observedAt||a.receivedAt-b.receivedAt);
  const latestIssue = observations.findLast(item => ['blocked','failed'].includes(item.stage) && item.reason);
  const result = {...row,observations,reason:row.server ? row.reason : latestIssue?.reason || observations.at(-1).reason};
  if (row.kind === entry.kind) {
    if (row.captureSource === 'server') {
      result.capturedAt=entry.capturedAt; result.date=day(entry.capturedAt); result.captureSource='device';
    }
    if (row.latitude == null) Object.assign(result,coordinates(entry));
    if (!row.platform && entry.platform) result.platform=entry.platform;
  }
  return result;
}
// Count one gesture per client ID. Keep distinct earlier server decisions when its delivery is retried.
function appendDecision(history,decision) {
  if (history.some(item => item.kind === decision.kind && item.code === decision.code && item.reason === decision.reason)) return history;
  return [...history,decision];
}
export function noteRefusedReplay(row,body,device,at,code,reason) {
  const details=capturedDetails(body,device,at), history=row.otherDecisions??[];
  const updated=appendDecision(history,{...details,code,reason,outcome:'rejected'});
  return updated === history ? row : {...row,otherDecisions:updated};
}
export function recordServerAttempt(previous, person, body, attemptId, device, at, code, response, outcome, reason) {
  const entry = capturedDetails(body,device,at);
  const row = {...baseRow(person,attemptId,entry),...(previous ? {id:previous.id,observations:previous.observations} : {}),
    outcome,reason,server:{code,body:response}};
  // Client delivery reports travel independently. Use device evidence only when the submission did not specify a tap time.
  if (entry.captureSource === 'server' && previous?.captureSource === 'device' && previous.kind === entry.kind) {
    row.capturedAt=previous.capturedAt; row.date=previous.date; row.captureSource='device';
  }
  if (previous && previous.kind === entry.kind) {
    if (row.latitude == null) Object.assign(row,coordinates(previous));
    if (!row.platform && previous.platform) row.platform=previous.platform;
  }
  if (previous?.server && (previous.outcome !== outcome || previous.reason !== reason || previous.server.code !== code)) {
    row.otherDecisions=appendDecision(previous.otherDecisions??[],{kind:previous.kind,outcome:previous.outcome,reason:previous.reason,
      capturedAt:previous.capturedAt,receivedAt:previous.receivedAt,device:previous.device,code:previous.server.code});
  } else if (previous?.otherDecisions) row.otherDecisions=previous.otherDecisions;
  return row;
}
export function visibleAttempt({server,...row}) { return row; }
export function listLocalPunchAttempts(rows, {date,branchIds,staffId,outcome,limit,offset,dateField}) {
  const matches = rows.filter(row => row[dateField === 'received' ? 'receivedDate' : 'date'] === date &&
    (!branchIds || branchIds.includes(row.branchId)) && (!staffId || row.staffId === staffId) && (!outcome || row.outcome === outcome));
  matches.sort((a,b) => b.capturedAt-a.capturedAt || b.id.localeCompare(a.id));
  return {attempts:matches.slice(offset, offset+limit),total:matches.length};
}
