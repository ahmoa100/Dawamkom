import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { openMysqlStorage } from '../mysql-storage.mjs';

const [direction, file] = process.argv.slice(2);
if (!['import', 'export'].includes(direction) || !file) {
  throw new Error('Usage: node ops/mysql-snapshot.mjs import|export <private snapshot file>');
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value, (_, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
    }
    return item;
  })).digest('hex');
}

function validate(snapshot) {
  assert.equal(snapshot?.version, 1);
  assert.ok(snapshot.state && snapshot.profile && Array.isArray(snapshot.partners));
  const ids = snapshot.partners.map(company => company.id);
  assert.ok(ids.every(id => typeof id === 'string' && id.length));
  assert.equal(new Set(ids).size, ids.length);
  return snapshot;
}

const incoming = direction === 'import' ? validate(JSON.parse(readFileSync(file, 'utf8'))) : null;
const store = await openMysqlStorage({ initialize: direction === 'import' });
try {
  if (incoming) {
    assert.equal(await store.read({ bootstrap: true }), null, 'Import requires an empty database.');
    await store.write(incoming);
  }
  const verifier = await openMysqlStorage();
  try {
    const stored = validate(await verifier.read());
    const sha256 = digest(stored);
    if (incoming) {
      assert.equal(sha256, digest(incoming), 'Imported data differs from the source snapshot.');
    } else {
      writeFileSync(file, JSON.stringify(stored), { mode: 0o600, flag: 'wx' });
    }
    console.log(JSON.stringify({ direction, companies: stored.partners.length, sha256 }));
  } finally {
    await verifier.close();
  }
} finally {
  await store.close();
}
