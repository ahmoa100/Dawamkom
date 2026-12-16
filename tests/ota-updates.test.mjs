import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';

// Starts a throwaway copy of the server with a fictional published update and checks the expo-updates protocol replies.
test('phone app updates: manifest, 204 when nothing new, files with hashes, and no way out of ota/', async () => {
  const root = path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawamkom-ota-'));
  for (const f of fs.readdirSync(root).filter(f => f.endsWith('.mjs'))) fs.copyFileSync(path.join(root, f), path.join(dir, f));
  fs.cpSync(path.join(root, 'public'), path.join(dir, 'public'), {recursive: true});
  const id = '22222222-2222-4222-8222-222222222222';
  const update = path.join(dir, 'ota', 'ios', 'dawamkom-1', id);
  fs.mkdirSync(path.join(update, 'assets'), {recursive: true});
  const bundle = Buffer.from('console.log("fictional bundle")'), image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  fs.writeFileSync(path.join(update, 'entry.hbc'), bundle);
  fs.writeFileSync(path.join(update, 'assets', 'abc.png'), image);
  const hash = bytes => createHash('sha256').update(bytes).digest('base64url');
  fs.writeFileSync(path.join(dir, 'ota', 'ios', 'dawamkom-1', 'latest.json'), JSON.stringify({id, createdAt: new Date().toISOString(), runtimeVersion: 'dawamkom-1',
    launchAsset: {hash: hash(bundle), key: 'k1', contentType: 'application/javascript', fileExtension: '.bundle', path: 'entry.hbc'},
    assets: [{hash: hash(image), key: 'k2', contentType: 'image/png', fileExtension: '.png', path: 'assets/abc.png'}], metadata: {}, extra: {expoClient: {name: 'fictional'}}}));
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'outside ota');
  const env = {...process.env, PORT: '0', DAWAMAK_HOST: '127.0.0.1', DAWAMAK_RUNTIME_MODE: 'preview'};
  for (const k of Object.keys(env)) if (/AWS|STORAGE|SES|MAIL|OAUTH|GOOGLE|VAPID|PUSH|BOOTSTRAP|SAMPLE|OTA_ORIGIN/.test(k) || k === 'DAWAMAK_PORT') delete env[k];
  const child = spawn(process.execPath, ['server.mjs'], {cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe']});
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Timeout')), 15000);
      child.stdout.on('data', value => { const match = String(value).match(/port (\d+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
      child.on('exit', code => { clearTimeout(timer); reject(Error('Exit ' + code)); });
    });
    const base = 'http://127.0.0.1:' + port;
    const manifest = headers => fetch(base + '/api/ota/manifest', {headers: {'expo-platform': 'ios', 'expo-runtime-version': 'dawamkom-1', ...headers}});

    const found = await manifest({});
    assert.equal(found.status, 200);
    assert.match(found.headers.get('content-type'), /^application\/json/);
    assert.equal(found.headers.get('expo-protocol-version'), '1');
    assert.equal(found.headers.get('expo-sfv-version'), '0');
    assert.equal(found.headers.get('cache-control'), 'private, max-age=0');
    const body = await found.json();
    assert.equal(body.id, id);
    assert.equal(body.launchAsset.path, undefined);
    assert.equal(body.launchAsset.url, base + '/ota/ios/dawamkom-1/' + id + '/entry.hbc');
    for (const asset of [body.launchAsset, ...body.assets]) {
      const file = await fetch(asset.url);
      assert.equal(file.status, 200);
      assert.equal(file.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      assert.equal(hash(Buffer.from(await file.arrayBuffer())), asset.hash, 'downloaded bytes match the manifest hash');
    }
    assert.equal((await fetch(body.assets[0].url)).headers.get('content-type'), 'image/png');
    assert.equal((await fetch(body.launchAsset.url)).headers.get('content-type'), 'application/javascript');

    for (const [label, headers] of [['already current', {'expo-current-update-id': id}], ['other runtime', {'expo-runtime-version': 'dawamkom-2'}],
      ['android', {'expo-platform': 'android'}], ['no headers', {'expo-platform': '', 'expo-runtime-version': ''}], ['traversal', {'expo-runtime-version': '../../ios'}]]) {
      const reply = await manifest(headers);
      assert.equal(reply.status, 204, label);
      assert.equal(reply.headers.get('expo-protocol-version'), '1', label);
    }
    for (const bad of ['/ota/../secret.txt', '/ota/%2e%2e/secret.txt', '/ota/ios/..%2F..%2Fsecret.txt', '/ota/ios/dawamkom-1/latest.json', '/ota/ios/dawamkom-1', '/ota/missing.png']) {
      const reply = await fetch(base + bad);
      assert.equal(reply.status, 404, bad);
      assert.doesNotMatch(await reply.text(), /outside ota/, bad);
    }
    assert.equal((await fetch(base + '/health')).status, 200, 'the site still answers');
  } finally {
    const exited = new Promise(resolve => child.exitCode === null ? child.once('exit', resolve) : resolve());
    child.kill();
    await exited;
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
});
