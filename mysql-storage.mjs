import {readFileSync} from 'node:fs';
import {assertRuntimeWrite, runtime} from './runtime-mode.mjs';
import {attachFiles, detachFiles} from './stored-files.mjs';

export function mysqlConnectionOptions(env = process.env) {
  if (env.DAWAMAK_STATE_BACKEND !== 'mysql' || env.DAWAMAK_STORAGE_BOOTSTRAP === '1') {
    throw new Error('MySQL requires explicit selection and an imported snapshot.');
  }
  const host = env.DAWAMAK_MYSQL_HOST;
  const user = env.DAWAMAK_MYSQL_USER;
  const password = env.DAWAMAK_MYSQL_PASSWORD;
  const database = env.DAWAMAK_MYSQL_DATABASE || 'dawamkom';
  if (!/^ls-[a-z0-9-]+\.[a-z0-9]+\.us-east-1\.rds\.amazonaws\.com$/.test(host || '') ||
      !user || !password || !['dawamkom', 'dawamkom_rehearsal'].includes(database)) {
    throw new Error('Expected the private Virginia Lightsail MySQL configuration.');
  }
  return {host, user, password, database, port: 3306, connectTimeout: 7000, connectionLimit: 4,
    supportBigNumbers: true, bigNumberStrings: true,
    ssl: { ca: readFileSync(new URL('./mysql-us-east-1-bundle.pem', import.meta.url)),
      rejectUnauthorized: true, verifyIdentity: true }};
}

export async function openMysqlStorage({initialize = false, prepareAttendance = false} = {}) {
  if (initialize && (runtime.mode !== 'live' || process.env.DAWAMAK_MYSQL_IMPORT !== '1')) {
    throw new Error('Schema initialization requires explicit import mode.');
  }
  const {createPool} = await import('mysql2/promise');
  const pool = createPool(mysqlConnectionOptions());
  try {
    if (initialize) await initializeSchema(pool);
    // Off by default: every version that is live or kept for rollback must first know how to read separate files.
    const separateFiles = process.env.DAWAMAK_SEPARATE_FILES === '1';
    if (separateFiles && runtime.writes) await initializeCompanyFiles(pool);
    const store = mysqlSnapshotStore(pool, initialize, {separateFiles});
    if (prepareAttendance) {
      await store.preparePunchAudit();
      console.info('MySQL attendance attempt ledger ready.');
    }
    return store;
  } catch (error) {
    await pool.end();
    throw error;
  }
}

export function mysqlSnapshotStore(pool, initialize = false, {separateFiles = false} = {}) {
  let revision, previousCompanies = new Map();
  let knownFiles = new Map(); // file text -> hash, for the files in the current records only
  let auditAvailable = false;
  async function readAudit(sql, parameters) {
    try {
      const [rows] = await pool.execute(sql, parameters);
      auditAvailable = true;
      return rows;
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE' && !auditAvailable) return [];
      throw error;
    }
  }
  async function preparePunchAudit() {
    if (auditAvailable) return;
    const columns = 'SELECT company_id,staff_id,attempt_id,row_id,branch_id,capture_date,received_date,captured_at,outcome,payload FROM attendance_punch_attempts LIMIT 0';
    await readAudit(columns, []);
    if (auditAvailable) return;
    // MySQL DDL implicitly commits. Run first-install setup outside the attendance transaction.
    assertRuntimeWrite();
    await initializePunchAudit(pool);
    await pool.execute(columns);
    auditAvailable = true;
  }
  return {
    close: () => pool.end(),
    preparePunchAudit,
    async getPunchAttempt(companyId, staffId, attemptId) {
      const [entry] = await readAudit(`SELECT payload FROM attendance_punch_attempts
        WHERE company_id=? AND staff_id=? AND attempt_id=?`, [companyId, staffId, attemptId]);
      return entry ? JSON.parse(entry.payload) : null;
    },
    async listPunchAttempts(companyId, {date,branchIds,staffId,outcome,limit,offset,dateField}) {
      if (branchIds && !branchIds.length) return {attempts:[],total:0};
      if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid audit pagination.');
      const dayColumn = dateField === 'received' ? 'received_date' : 'capture_date';
      const clauses = ['company_id=?', `${dayColumn}=?`];
      const params = [companyId, date];
      if (branchIds) {
        clauses.push(`branch_id IN (${branchIds.map(() => '?').join(',')})`);
        params.push(...branchIds);
      }
      if (staffId) { clauses.push('staff_id=?'); params.push(staffId); }
      if (outcome) { clauses.push('outcome=?'); params.push(outcome); }
      const where = clauses.join(' AND ');
      const counts = await readAudit(`SELECT COUNT(*) AS total FROM attendance_punch_attempts WHERE ${where}`, params);
      const total = Number(counts[0]?.total ?? 0);
      if (total <= offset) return {attempts:[],total};
      const rows = await readAudit(`SELECT payload FROM attendance_punch_attempts WHERE ${where}
        ORDER BY captured_at DESC,row_id DESC LIMIT ${limit} OFFSET ${offset}`, params);
      return {attempts:rows.map(entry => JSON.parse(entry.payload)),total};
    },
    async read({bootstrap=false}={}) {
      const db=await pool.getConnection();
      try {
        await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
        const [[meta]]=await db.execute('SELECT revision, platform FROM snapshot_meta WHERE id=1');
        if (!meta && !(bootstrap && initialize)) throw new Error('Staging database has no imported snapshot.');
        if (!meta || meta.revision === revision) { await db.commit(); return null; }
        const [rows]=await db.execute('SELECT company_id, position, payload FROM company_snapshots ORDER BY position');
        const cached=new Map([...knownFiles].map(([text,hash])=>[hash,text]));
        const files=new Map(), companies=new Map(), partners=[];
        for(const row of rows){
          const record=JSON.parse(row.payload), hashes=new Set(record.storedFiles??[]);
          const missing=[...hashes].filter(hash=>!files.has(hash)&&!cached.has(hash));
          // A few at a time keeps each reply small.
          for(let start=0;start<missing.length;start+=8){
            const part=missing.slice(start,start+8);
            const [found]=await db.execute(`SELECT hash, content FROM company_files WHERE company_id=? AND hash IN (${part.map(()=>'?').join(',')})`,[row.company_id,...part]);
            for(const file of found)files.set(file.hash,file.content);
          }
          for(const hash of hashes)if(!files.has(hash)&&cached.has(hash))files.set(hash,cached.get(hash));
          partners.push(attachFiles(record,files));
          companies.set(row.company_id,{position:row.position,payload:row.payload,files:hashes});
        }
        const saved={...JSON.parse(meta.platform),partners};
        if (saved.version !== 1 || !saved.state || !saved.profile) throw new Error('Invalid MySQL snapshot.');
        await db.commit();
        previousCompanies=companies;
        knownFiles=new Map([...files].map(([hash,text])=>[text,hash]));
        revision=meta.revision;
        return saved;
      } catch (error) { await db.rollback(); throw error; }
      finally { db.release(); }
    },
    async write({partners,...platform}, {punchAttempts=[]} = {}) {
      assertRuntimeWrite();
      if (punchAttempts.length) await preparePunchAudit();
      const db=await pool.getConnection();
      try {
        await db.beginTransaction();
        const [[meta]]=await db.execute('SELECT revision FROM snapshot_meta WHERE id=1 FOR UPDATE');
        if (meta?.revision !== revision) throw Object.assign(new Error('Staging state changed.'),{$metadata:{httpStatusCode:412}});
        const next = new Map(), contents = new Map();
        for(const [position,company] of partners.entries()){
          const {record,files}=separateFiles?detachFiles(company,knownFiles):{record:company,files:new Map()};
          next.set(company.id,{position,payload:JSON.stringify(record),files:new Set(files.keys())});
          contents.set(company.id,files);
        }
        for(const [id,before] of previousCompanies) if(!next.has(id)) {
          await db.execute('DELETE FROM company_snapshots WHERE company_id=?',[id]);
          if(before.files.size)await db.execute('DELETE FROM company_files WHERE company_id=?',[id]);
        }
        for(const [id,entry] of next){
          const before=previousCompanies.get(id);
          if(before?.position===entry.position && before.payload===entry.payload)continue;
          // Files are saved with the record that names them, or not at all. Only new ones are sent.
          for(const hash of entry.files)if(!before?.files.has(hash))
            await db.execute('INSERT IGNORE INTO company_files(company_id,hash,content) VALUES (?,?,?)',[id,hash,contents.get(id).get(hash)]);
          await db.execute(`INSERT INTO company_snapshots(company_id,position,payload) VALUES (?,?,?) AS updated
            ON DUPLICATE KEY UPDATE position=updated.position,payload=updated.payload`,[id,entry.position,entry.payload]);
          for(const hash of before?.files??[])if(!entry.files.has(hash))
            await db.execute('DELETE FROM company_files WHERE company_id=? AND hash=?',[id,hash]);
        }
        for (const {companyId,row} of punchAttempts) {
          await db.execute(`INSERT INTO attendance_punch_attempts
            (company_id,staff_id,attempt_id,row_id,branch_id,capture_date,received_date,captured_at,outcome,payload)
            VALUES (?,?,?,?,?,?,?,?,?,?) AS incoming ON DUPLICATE KEY UPDATE
            row_id=incoming.row_id,branch_id=incoming.branch_id,capture_date=incoming.capture_date,
            received_date=incoming.received_date,captured_at=incoming.captured_at,outcome=incoming.outcome,payload=incoming.payload`,
            [companyId,row.staffId,row.attemptId,row.id,row.branchId??null,row.date,row.receivedDate,row.capturedAt,row.outcome,JSON.stringify(row)]);
        }
        const nextRevision=String(BigInt(revision??0)+1n), serialized=JSON.stringify({version:1,...platform});
        if(meta)await db.execute('UPDATE snapshot_meta SET revision=?,platform=? WHERE id=1',[nextRevision,serialized]);
        else await db.execute('INSERT INTO snapshot_meta(id,revision,platform) VALUES (1,?,?)',[nextRevision,serialized]);
        await db.commit();
        previousCompanies=next;
        knownFiles=new Map([...contents.values()].flatMap(files=>[...files].map(([hash,text])=>[text,hash])));
        revision=nextRevision;
      } catch(error){await db.rollback();throw error;}
      finally{db.release();}
    },
  };
}

export async function initializeCompanyFiles(pool) {
  await pool.execute(`CREATE TABLE IF NOT EXISTS company_files (
    company_id VARCHAR(64) NOT NULL, hash CHAR(64) NOT NULL, content LONGTEXT NOT NULL,
    PRIMARY KEY (company_id,hash)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`);
}

async function initializePunchAudit(pool) {
  await pool.execute(`CREATE TABLE IF NOT EXISTS attendance_punch_attempts (
    company_id VARCHAR(64) NOT NULL, staff_id VARCHAR(128) NOT NULL, attempt_id CHAR(36) NOT NULL,
    row_id CHAR(36) NOT NULL, branch_id VARCHAR(128), capture_date DATE NOT NULL, received_date DATE NOT NULL,
    captured_at BIGINT NOT NULL, outcome VARCHAR(16) NOT NULL, payload MEDIUMTEXT NOT NULL,
    PRIMARY KEY (company_id,staff_id,attempt_id),
    INDEX by_capture (company_id,capture_date,captured_at,row_id),
    INDEX by_receipt (company_id,received_date,captured_at,row_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`);
}

async function initializeSchema(pool) {
  await pool.execute(`CREATE TABLE IF NOT EXISTS snapshot_meta (
    id INT PRIMARY KEY, revision BIGINT NOT NULL, platform MEDIUMTEXT NOT NULL
  ) ENGINE=InnoDB`);
  await pool.execute(`CREATE TABLE IF NOT EXISTS company_snapshots (
    company_id VARCHAR(64) PRIMARY KEY, position INT NOT NULL, payload LONGTEXT NOT NULL
  ) ENGINE=InnoDB`);
}
