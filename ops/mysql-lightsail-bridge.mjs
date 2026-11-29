import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { openMysqlStorage } from '../mysql-storage.mjs';

const env = process.env;
const operation = env.DAWAMAK_MYSQL_OPERATION;
const expected = env.DAWAMAK_MIGRATION_ETAG;
const destination = env.DAWAMAK_MIGRATION_DESTINATION;
const probe = operation === 'probe';
assert.ok(['probe', 'import', 'export'].includes(operation));
assert.equal(env.DAWAMAK_STATE_BACKEND, 'mysql');
assert.equal(env.DAWAMAK_MYSQL_DATABASE, probe ? 'dawamkom_rehearsal' : 'dawamkom');

function digest(snapshot) {
  return createHash('sha256').update(JSON.stringify(snapshot, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  })).digest('hex');
}

async function readSql() {
  const store = await openMysqlStorage();
  try { return await store.read(); } finally { await store.close(); }
}

function signedDestination(value, bucket, key) {
  const url = new URL(value);
  assert.equal(url.protocol, 'https:');
  assert.ok([bucket + '.s3.amazonaws.com', bucket + '.s3.us-east-1.amazonaws.com'].includes(url.hostname));
  assert.equal(decodeURIComponent(url.pathname), '/' + key);
  assert.equal(url.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  return url;
}

if (probe) {
  const test = await readSql();
  assert.equal(test.partners.length, 11);
  assert.equal(test.partners[0].workspace.company, 'Synthetic company 0');
  console.log('DAWAMKOM_MYSQL_PRIVATE_PROBE_OK');
} else {
  assert.equal(env.DAWAMAK_RUNTIME_MODE, 'live');
  assert.ok(env.DAWAMAK_STORAGE_BUCKET && expected);
  assert.match(destination, /^dawamkom\/mysql-(?:precutover-backups|rollback)\/[a-zA-Z0-9_-]+\/state\.json$/);
  const bucket = env.DAWAMAK_STORAGE_BUCKET;
  const source = env.DAWAMAK_STORAGE_KEY || 'dawamkom/state.json';
  assert.notEqual(destination, source);
  const s3 = new S3Client({region: env.DAWAMAK_STORAGE_REGION || 'us-east-1'});
  const original = {Bucket: bucket, Key: source};
  if (operation === 'import') {
    assert.ok(destination.includes('/mysql-precutover-backups/'));
    const reply = await s3.send(new GetObjectCommand({...original, IfMatch: expected}));
    const sourceJson = await reply.Body.transformToString();
    const snapshot = JSON.parse(sourceJson);
    assert.equal(snapshot.version, 1);
    assert.ok(snapshot.state && snapshot.profile && Array.isArray(snapshot.partners));
    const backupVersion = env.DAWAMAK_MIGRATION_BACKUP_VERSION;
    assert.ok(backupVersion, 'A verified S3 backup receipt is required before importing.');
    const store = await openMysqlStorage({initialize: true});
    try {
      const prior = await store.read({bootstrap:true});
      const nextHash = digest(snapshot);
      if (!prior || digest(prior) !== nextHash) {
        if (prior) {
          const replaceHash = env.DAWAMAK_MIGRATION_REPLACE_SHA256;
          assert.match(replaceHash || '', /^[0-9a-f]{64}$/);
          assert.equal(digest(prior), replaceHash, 'MySQL has changed since the last verified import.');
        }
        await store.write(snapshot);
      }
    } finally { await store.close(); }
    assert.equal(digest(await readSql()), digest(snapshot));
    console.log('DAWAMKOM_MYSQL_IMPORT_OK', JSON.stringify({companies:snapshot.partners.length, backupVersion, sha256:digest(snapshot)}));
  } else {
    assert.ok(destination.includes('/mysql-rollback/'));
    const snapshot = await readSql();
    const upload = signedDestination(env.DAWAMAK_MIGRATION_UPLOAD_URL, bucket, destination);
    const download = signedDestination(env.DAWAMAK_MIGRATION_DOWNLOAD_URL, bucket, destination);
    const written = await fetch(upload, {method:'PUT', body:JSON.stringify(snapshot),
      headers:{'If-None-Match':'*', 'x-amz-server-side-encryption':'AES256'},
      signal:AbortSignal.timeout(60000)});
    assert.equal(written.status, 200, 'Rollback snapshot upload failed.');
    const restored = await fetch(download, {signal:AbortSignal.timeout(60000)});
    assert.equal(restored.status, 200, 'Rollback snapshot download failed.');
    assert.equal(digest(await restored.json()), digest(snapshot));
    console.log('DAWAMKOM_MYSQL_EXPORT_OK', JSON.stringify({companies:snapshot.partners.length,
      rollbackVersion:written.headers.get('x-amz-version-id'), sha256:digest(snapshot)}));
  }
  s3.destroy();
}

const childEnv = {...env, DAWAMAK_STATE_BACKEND:'s3'};
for (const key of Object.keys(childEnv)) if (key.startsWith('DAWAMAK_MYSQL_')) delete childEnv[key];
if (!probe) childEnv.DAWAMAK_RUNTIME_MODE = 'maintenance';
const child = spawn(process.execPath, ['server.mjs'], {env:childEnv, stdio:'inherit'});
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => child.kill(signal));
child.on('exit', code => {process.exitCode = code ?? 1;});
