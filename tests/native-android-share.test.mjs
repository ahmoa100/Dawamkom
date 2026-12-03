import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import test from 'node:test';
import {createAndroidShareCache, shareRetentionMs} from '../dawamkom-native/src/android-share-cache.mjs';

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-handoff-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  let clock = Date.now();
  class Entry {
    constructor(parent, ...names) {
      const base = parent instanceof Entry ? parent.path : fileURLToPath(parent);
      this.path = path.join(base, ...names);
      this.uri = pathToFileURL(this.path).href;
    }
    get exists() { return fs.existsSync(this.path); }
    get name() { return path.basename(this.path); }
  }
  class File extends Entry {
    async copy(to) { await fs.promises.copyFile(this.path, to.path, fs.constants.COPYFILE_EXCL); }
    get modificationTime() { return fs.statSync(this.path).mtimeMs; }
    create() { fs.writeFileSync(this.path, ''); fs.utimesSync(this.path, clock / 1000, clock / 1000); }
  }
  class Directory extends Entry {
    create(options) { fs.mkdirSync(this.path, {recursive: options?.idempotent === true}); }
    delete() { fs.rmSync(this.path, {recursive: true}); }
    list() {
      return fs.readdirSync(this.path, {withFileTypes: true}).map(entry =>
        entry.isDirectory() ? new Directory(this, entry.name) : new File(this, entry.name));
    }
  }
  const base = new Directory(pathToFileURL(temp).href);
  const cache = new Directory(base, 'private-cache');
  cache.create();
  const root = new Directory(cache, 'dawamkom-outgoing');
  const scratch = new Directory(base, 'scratch');
  scratch.create();
  const restart = () => createAndroidShareCache({Directory, File, Paths: {cache}, randomUUID, now: () => clock});
  const input = (name, contents) => {
    const file = new File(scratch, name);
    fs.writeFileSync(file.path, contents);
    return file.uri;
  };
  const downloadInto = sources => async batch => {
    const files = [];
    for (const uri of sources) {
      const source = new File(uri);
      const dest = new File(batch, source.name);
      await source.copy(dest);
      files.push(dest.uri);
    }
    return files;
  };
  return {cache, root, scratch, restart, input, downloadInto, advance: ms => { clock += ms; }};
}

const read = uri => fs.readFileSync(fileURLToPath(uri), 'utf8');
const canShare = () => true;

test('single and multi attendance handoffs can be read after the view-shot files are released', async t => {
  const f = fixture(t);
  const uploads = f.restart();
  const sources = [f.input('viewshot-134.png', 'first card'), f.input('viewshot-229.png', 'second card')];
  const shared = [];
  for (const selection of [sources.slice(0, 1), sources]) {
    const success = await uploads.shareAttendance(selection, canShare, async uris => {
      shared.push(uris); // A real chooser can resolve before the recipient reads any bytes.
      return true;
    });
    assert.equal(success, true);
  }
  f.scratch.delete();
  assert.deepEqual(shared.map(batch => batch.map(read)), [['first card'], ['first card', 'second card']]);
  assert.deepEqual(shared[1].map(uri => path.basename(fileURLToPath(uri))), ['Attendance-1.png', 'Attendance-2.png']);
  assert.notEqual(shared[0][0], shared[1][0]);
  assert.ok(shared.flat().every(uri => fileURLToPath(uri).startsWith(f.cache.path + path.sep)));
});

test('wallet filenames and independent target copies survive scratch cleanup and expire across a restart', async t => {
  const f = fixture(t);
  const sources = [f.input('وثيقة #1.pdf', 'document'), f.input('وثيقة (2).jpg', 'image')];
  let shared;
  await f.restart().share(f.downloadInto(sources), canShare, async uris => { shared = uris; return true; });
  f.scratch.delete();
  f.advance(shareRetentionMs - 100);
  f.restart().prune();
  assert.deepEqual(shared.map(read), ['document', 'image']);
  assert.deepEqual(shared.map(uri => path.basename(fileURLToPath(uri))), ['وثيقة #1.pdf', 'وثيقة (2).jpg']);
  f.advance(200);
  f.restart().prune();
  assert.deepEqual(f.root.list(), []);
});

test('a still-open chooser and another simultaneous export have independent leases', async t => {
  const f = fixture(t);
  const uploads = f.restart();
  const sources = [f.input('scanned.pdf', 'sample')];
  const entered = Promise.withResolvers(), chosen = Promise.withResolvers();
  let first, second;
  const held = uploads.share(f.downloadInto(sources), canShare, async uris => {
    [first] = uris;
    entered.resolve();
    return chosen.promise;
  });
  await entered.promise;
  f.advance(shareRetentionMs + 100);
  await uploads.share(f.downloadInto(sources), canShare, async uris => { [second] = uris; return true; });
  assert.notEqual(first, second);
  assert.equal(read(first), 'sample');
  f.advance(shareRetentionMs - 2000);
  chosen.resolve(true);
  await held;
  f.advance(3000);
  f.restart().prune();
  assert.equal(read(first), 'sample');
  assert.equal(fs.existsSync(fileURLToPath(second)), false);
});

test('partial copy, pre-handoff cancellation and process death clean up without exposing a partial selection', async t => {
  const f = fixture(t);
  const uploads = f.restart();
  const first = f.input('one.pdf', '1');
  const missing = new URL('missing.pdf', first).href;
  const never = () => assert.fail('The sheet must receive a complete selection');
  await assert.rejects(uploads.share(f.downloadInto([first, missing]), canShare, never));
  let checks = 0;
  assert.equal(await uploads.shareAttendance([first], () => ++checks < 3, never), false);
  assert.deepEqual(f.root.list(), []);
  let exposed;
  await assert.rejects(uploads.share(f.downloadInto([first]), canShare, async uris => {
    [exposed] = uris;
    throw Error('Chooser closed after handoff');
  }));
  f.scratch.delete();
  assert.equal(read(exposed), '1');
  fs.unlinkSync(path.join(path.dirname(fileURLToPath(exposed)), '.handoff')); // Simulate a killed process.
  f.restart().prune();
  assert.equal(read(exposed), '1');
  f.advance(shareRetentionMs + 100);
  f.restart().prune();
  assert.deepEqual(f.root.list(), []);
});
