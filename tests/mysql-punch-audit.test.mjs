import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mysqlSnapshotStore} from '../mysql-storage.mjs';

// Optional integration test on a disposable local MySQL 8 server. Only the random fixture database is used.
const port = Number(process.env.DAWAMK_AUDIT_FIXTURE_MYSQL_PORT);
test('MySQL retains scoped attempts and commits the punch, audit and revision together', {skip:!port}, async t => {
  const {createPool} = (await import(process.env.DAWAMK_AUDIT_FIXTURE_MYSQL_DRIVER || 'mysql2/promise')).default;
  const config = {host:'127.0.0.1',port,user:'root',supportBigNumbers:true,bigNumberStrings:true};
  const control = createPool(config);
  const database = 'audit_fixture_' + randomUUID().replaceAll('-','');
  await control.execute('CREATE DATABASE ' + database);
  const pool = createPool({...config,database});
  t.after(async () => {
    await pool.end();
    await control.execute('DROP DATABASE ' + database);
    await control.end();
  });
  await pool.execute('CREATE TABLE snapshot_meta (id INT PRIMARY KEY,revision BIGINT NOT NULL,platform MEDIUMTEXT NOT NULL) ENGINE=InnoDB');
  await pool.execute('CREATE TABLE company_snapshots (company_id VARCHAR(64) PRIMARY KEY,position INT NOT NULL,payload LONGTEXT NOT NULL) ENGINE=InnoDB');
  const store = mysqlSnapshotStore(pool);
  const state = {version:1,partners:[{id:'a'},{id:'b'}],profile:{},state:{}};
  const id = randomUUID();
  const row = {id:randomUUID(),staffId:'staff1',attemptId:id,kind:'out',branchId:'west',date:'2026-12-03',receivedDate:'2026-12-04',
    capturedAt:1796310000000,outcome:'observed',reason:'بانتظار الاتصال',observations:[]};
  const query = {date:row.date,branchIds:null,limit:20,offset:0};
  assert.equal(await store.getPunchAttempt('a','staff1',id),null);
  assert.deepEqual(await store.listPunchAttempts('a',query),{attempts:[],total:0});
  await store.preparePunchAudit();
  assert.equal(Number((await pool.execute('SELECT COUNT(*) AS n FROM attendance_punch_attempts'))[0][0].n),0);
  await mysqlSnapshotStore(pool).preparePunchAudit();
  await store.write(state, {punchAttempts:[{companyId:'a',row},{companyId:'b',row:{...row,kind:'in'}}]});
  const concurrent = mysqlSnapshotStore(pool);
  await concurrent.read();
  const final = {...row,outcome:'rejected',reason:'خارج الموقع'};
  await store.write(state, {punchAttempts:[{companyId:'a',row:final}]});
  assert.deepEqual(await store.getPunchAttempt('a','staff1',id),final);
  assert.equal((await store.getPunchAttempt('b','staff1',id)).kind,'in');
  assert.equal(await store.getPunchAttempt('a','staff2',id),null);
  assert.deepEqual(await store.listPunchAttempts('a',{...query,staffId:'staff1',branchIds:['west'],outcome:'rejected'}),{attempts:[final],total:1});
  assert.deepEqual(await store.listPunchAttempts('a',{...query,offset:1}),{attempts:[],total:1});
  assert.equal((await store.listPunchAttempts('a',{...query,branchIds:['east']})).total,0);
  assert.equal((await store.listPunchAttempts('a',{...query,date:row.receivedDate,dateField:'received'})).total,1);
  const newId = randomUUID();
  await assert.rejects(concurrent.write(state, {punchAttempts:[{companyId:'a',row:{...row,attemptId:newId}}]}),err => err.$metadata?.httpStatusCode === 412);
  await assert.rejects(store.write({...state,partners:[{id:'a',attendance:['uncommitted']},{id:'b'}]},
    {punchAttempts:[{companyId:'a',row:{...row,attemptId:newId,receivedDate:'invalid-date'}}]}));
  assert.equal(await store.getPunchAttempt('a','staff1',newId),null);
  const reopened = mysqlSnapshotStore(pool);
  assert.deepEqual((await reopened.read()).partners,state.partners);
  assert.deepEqual(await reopened.getPunchAttempt('a','staff1',id),final);
});
