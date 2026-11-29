import {assertRuntimeWrite} from './runtime-mode.mjs';

export async function openMysqlStorage() {
  const uri = process.env.DAWAMAK_STAGING_MYSQL_URL;
  if (process.env.DAWAMAK_RUNTIME_MODE !== 'preview' || process.env.DAWAMAK_STORAGE_BUCKET)
    throw new Error('MySQL pilot requires isolated preview mode.');
  const url = new URL(uri);
  if (url.protocol !== 'mysql:' || !['127.0.0.1','localhost'].includes(url.hostname) || url.pathname !== '/dawamkom_staging')
    throw new Error('Expected the local Dawamkom staging database.');
  const {createPool} = await import('mysql2/promise');
  const pool = createPool({uri, connectionLimit:4, supportBigNumbers:true, bigNumberStrings:true});
  await pool.execute(`CREATE TABLE IF NOT EXISTS snapshot_meta (
    id INT PRIMARY KEY, revision BIGINT NOT NULL, platform MEDIUMTEXT NOT NULL
  ) ENGINE=InnoDB`);
  await pool.execute(`CREATE TABLE IF NOT EXISTS company_snapshots (
    company_id VARCHAR(64) PRIMARY KEY, position INT NOT NULL, payload LONGTEXT NOT NULL
  ) ENGINE=InnoDB`);
  let revision, previousCompanies = new Map();
  return {
    close: () => pool.end(),
    async read({bootstrap=false}={}) {
      const db=await pool.getConnection();
      try {
        await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
        const [[meta]]=await db.execute('SELECT revision, platform FROM snapshot_meta WHERE id=1');
        if (!meta && !bootstrap) throw new Error('Staging database has no imported snapshot.');
        if (!meta || meta.revision === revision) { await db.commit(); return null; }
        const [rows]=await db.execute('SELECT company_id, position, payload FROM company_snapshots ORDER BY position');
        const saved={...JSON.parse(meta.platform),partners:rows.map(row=>JSON.parse(row.payload))};
        await db.commit();
        previousCompanies=new Map(rows.map(row=>[row.company_id,{position:row.position,payload:row.payload}]));
        revision=meta.revision;
        return saved;
      } catch (error) { await db.rollback(); throw error; }
      finally { db.release(); }
    },
    async write({partners,...platform}) {
      assertRuntimeWrite();
      const db=await pool.getConnection();
      try {
        await db.beginTransaction();
        const [[meta]]=await db.execute('SELECT revision FROM snapshot_meta WHERE id=1 FOR UPDATE');
        if (meta?.revision !== revision) throw Object.assign(new Error('Staging state changed.'),{$metadata:{httpStatusCode:412}});
        const next = new Map(partners.map((company,position)=>[company.id,{position,payload:JSON.stringify(company)}]));
        for(const id of previousCompanies.keys()) if(!next.has(id)) await db.execute('DELETE FROM company_snapshots WHERE company_id=?',[id]);
        for(const [id,entry] of next){
          const before=previousCompanies.get(id);
          if(before?.position===entry.position && before.payload===entry.payload)continue;
          await db.execute(`INSERT INTO company_snapshots(company_id,position,payload) VALUES (?,?,?) AS updated
            ON DUPLICATE KEY UPDATE position=updated.position,payload=updated.payload`,[id,entry.position,entry.payload]);
        }
        const nextRevision=String(BigInt(revision??0)+1n), serialized=JSON.stringify({version:1,...platform});
        if(meta)await db.execute('UPDATE snapshot_meta SET revision=?,platform=? WHERE id=1',[nextRevision,serialized]);
        else await db.execute('INSERT INTO snapshot_meta(id,revision,platform) VALUES (1,?,?)',[nextRevision,serialized]);
        await db.commit();
        previousCompanies=next;
        revision=nextRevision;
      } catch(error){await db.rollback();throw error;}
      finally{db.release();}
    },
  };
}
