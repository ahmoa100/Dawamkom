import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {attachFiles, detachFiles} from '../stored-files.mjs';
import {initializeCompanyFiles, mysqlSnapshotStore} from '../mysql-storage.mjs';

const file = size => 'data:application/pdf;base64,' + randomBytes(size).toString('base64');
const roundTrip = company => {
  const {record, files} = detachFiles(company, new Map());
  return attachFiles(JSON.parse(JSON.stringify(record)), files);
};

test('files leave the record as references and come back unchanged; small text stays', () => {
  const data = file(20000);
  const company = {id: 'a', workspace: {documents: [{name: 'عقد', data}, {name: 'copy', data}], requests: [{attachment: {data: file(9000)}}], punches: [{id: 'p1'}]}};
  const {record, files} = detachFiles(company, new Map());
  assert.equal(files.size, 2);
  assert.ok(JSON.stringify(record).length < 1000);
  assert.equal(record.workspace.punches, company.workspace.punches);
  assert.equal(company.workspace.documents[0].data, data);
  assert.deepEqual(roundTrip(company), company);
  assert.deepEqual(detachFiles({id: 'b', workspace: {name: 'x'}}, new Map()).record, {id: 'b', workspace: {name: 'x'}});
});

test('text typed to look like a reference is only text, and a lost file is an error rather than a blank document', () => {
  const typed = 'dawamkom-file:v1:' + 'a'.repeat(64);
  const company = {id: 'a', note: typed, workspace: {documents: [{data: file(9000)}]}};
  assert.deepEqual(roundTrip(company), company);
  assert.deepEqual(attachFiles({id: 'a', note: typed}, new Map()), {id: 'a', note: typed});
  assert.throws(() => attachFiles(detachFiles(company, new Map()).record, new Map()), /missing/);
});

// Optional integration test on a disposable local MySQL 8 server. Only the random fixture database is used.
const port = Number(process.env.DAWAMK_AUDIT_FIXTURE_MYSQL_PORT);
test('saves send only new files, stay atomic, and switch on and off without losing anything', {skip: !port}, async t => {
  const {createPool} = (await import(process.env.DAWAMK_AUDIT_FIXTURE_MYSQL_DRIVER || 'mysql2/promise')).default;
  const config = {host: '127.0.0.1', port, user: 'root', supportBigNumbers: true, bigNumberStrings: true};
  const control = createPool(config), database = 'files_fixture_' + randomUUID().replaceAll('-', '');
  await control.execute('CREATE DATABASE ' + database);
  const pool = createPool({...config, database});
  t.after(async () => { await pool.end(); await control.execute('DROP DATABASE ' + database); await control.end(); });
  await pool.execute('CREATE TABLE snapshot_meta (id INT PRIMARY KEY,revision BIGINT NOT NULL,platform MEDIUMTEXT NOT NULL) ENGINE=InnoDB');
  await pool.execute('CREATE TABLE company_snapshots (company_id VARCHAR(64) PRIMARY KEY,position INT NOT NULL,payload LONGTEXT NOT NULL) ENGINE=InnoDB');
  const count = async () => Number((await pool.execute('SELECT COUNT(*) AS n FROM company_files'))[0][0].n);
  const size = async () => Number((await pool.execute('SELECT SUM(LENGTH(payload)) AS n FROM company_snapshots'))[0][0].n);
  const base = {version: 1, profile: {}, state: {}};
  const one = file(30000), two = file(30000);
  const state = {...base, partners: [{id: 'a', docs: [{data: one}, {data: two}], punches: []}, {id: 'b', docs: [{data: one}]}]};

  const before = mysqlSnapshotStore(pool);
  await before.write(state);
  await initializeCompanyFiles(pool);
  const on = mysqlSnapshotStore(pool, false, {separateFiles: true});
  assert.deepEqual((await on.read()).partners, state.partners);
  const punched = {...state, partners: [{...state.partners[0], punches: ['p1']}, state.partners[1]]};
  await on.write(punched);
  assert.equal(await count(), 3);
  assert.ok(await size() < 2000);
  const other = mysqlSnapshotStore(pool); // a version with the switch off still reads everything
  assert.deepEqual((await other.read()).partners, punched.partners);
  assert.equal(await other.read(), null);

  const removed = {...punched, partners: [{...punched.partners[0], docs: [{data: two}]}, punched.partners[1]]};
  await on.write(structuredClone(removed));
  assert.equal(await count(), 2);
  assert.deepEqual((await other.read()).partners, removed.partners);
  assert.deepEqual((await mysqlSnapshotStore(pool).read()).partners, removed.partners);

  const stale = mysqlSnapshotStore(pool, false, {separateFiles: true});
  await stale.read();
  await on.write({...removed, partners: [removed.partners[0]]});
  assert.equal(await count(), 1);
  await assert.rejects(stale.write(state), error => error.$metadata?.httpStatusCode === 412);
  assert.equal(await count(), 1);

  await other.read();
  await other.write({...removed, partners: [removed.partners[0]]}); // switching off puts files back in the record
  assert.equal(await count(), 0);
  assert.deepEqual((await mysqlSnapshotStore(pool).read()).partners, [removed.partners[0]]);
});
