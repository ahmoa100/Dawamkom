import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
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
  const output = {Bucket: bucket, Key: destination};
  if (operation === 'import') {
    assert.ok(destination.includes('/mysql-precutover-backups/'));
    const reply = await s3.send(new GetObjectCommand({...original, IfMatch: expected}));
    const sourceJson = await reply.Body.transformToString();
    const snapshot = JSON.parse(sourceJson);
    assert.equal(snapshot.version, 1);
    assert.ok(snapshot.state && snapshot.profile && Array.isArray(snapshot.partners));
    const backup = await s3.send(new PutObjectCommand({...output, Body: sourceJson, IfNoneMatch:'*',
      ContentType:'application/json', ServerSideEncryption:'AES256'}));
    assert.ok(backup.ETag);
    const store = await openMysqlStorage({initialize: true});
    try {
      assert.equal(await store.read({bootstrap:true}), null, 'Expected an empty production SQL database.');
      await store.write(snapshot);
    } finally { await store.close(); }
    assert.equal(digest(await readSql()), digest(snapshot));
    console.log('DAWAMKOM_MYSQL_IMPORT_OK', JSON.stringify({companies:snapshot.partners.length, backupVersion:backup.VersionId, sha256:digest(snapshot)}));
  } else {
    assert.ok(destination.includes('/mysql-rollback/'));
    const snapshot = await readSql();
    const rollback = await s3.send(new PutObjectCommand({...output, Body:JSON.stringify(snapshot), IfNoneMatch:'*',
      ContentType:'application/json', ServerSideEncryption:'AES256'}));
    assert.ok(rollback.ETag);
    const restored = await s3.send(new GetObjectCommand({...output, IfMatch:rollback.ETag}));
    assert.equal(digest(JSON.parse(await restored.Body.transformToString())), digest(snapshot));
    console.log('DAWAMKOM_MYSQL_EXPORT_OK', JSON.stringify({companies:snapshot.partners.length, rollbackVersion:rollback.VersionId, sha256:digest(snapshot)}));
  }
  s3.destroy();
}

const childEnv = {...env, DAWAMAK_STATE_BACKEND:'s3'};
for (const key of Object.keys(childEnv)) if (key.startsWith('DAWAMAK_MYSQL_')) delete childEnv[key];
if (!probe) childEnv.DAWAMAK_RUNTIME_MODE = 'maintenance';
const child = spawn(process.execPath, ['server.mjs'], {env:childEnv, stdio:'inherit'});
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => child.kill(signal));
child.on('exit', code => {process.exitCode = code ?? 1;});
