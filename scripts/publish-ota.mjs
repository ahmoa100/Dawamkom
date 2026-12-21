#!/usr/bin/env node
// Publish the phone app's JavaScript and images as an over-the-air update:  node scripts/publish-ota.mjs <ios|android>
// Exports dawamkom-native with the same environment as the store build (eas.json "production" profile), copies the bundle
// and assets to ota/<platform>/<runtimeVersion>/<id>/ and writes latest.json. Commit ota/ and release to put it live.
// Only for JavaScript and asset changes. A native change (new native library, permission, icon, plugin, SDK upgrade)
// needs a new store build and a new runtimeVersion in dawamkom-native/app.config.js.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const platform = process.argv[2];
if (!['ios', 'android'].includes(platform)) {
  console.error('Usage: node scripts/publish-ota.mjs <ios|android>');
  process.exit(1);
}
const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'dawamkom-native');
const profile = JSON.parse(readFileSync(join(app, 'eas.json'), 'utf8')).build.production;
const env = { ...process.env, ...profile.env, EAS_BUILD_PROFILE: 'production', DAWAMKOM_RELEASE: 'production', NODE_ENV: 'production' };
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
// Windows runs npx through the shell, so arguments with spaces (folder names) need quotes there.
const quote = arg => process.platform === 'win32' && /\s/.test(arg) ? '"' + arg + '"' : arg;
const run = (args, options = {}) => execFileSync(npx, args.map(quote), { cwd: app, env, shell: process.platform === 'win32', ...options });

const expoClient = JSON.parse(run(['expo', 'config', '--type', 'public', '--json']).toString());
const runtimeVersion = expoClient.runtimeVersion;
if (typeof runtimeVersion !== 'string' || !/^[A-Za-z0-9._-]+$/.test(runtimeVersion)) {
  throw new Error('The production config needs a fixed runtimeVersion string, found ' + JSON.stringify(runtimeVersion));
}

const out = mkdtempSync(join(tmpdir(), 'dawamkom-ota-'));
try {
  run(['expo', 'export', '--platform', platform, '--output-dir', out], { stdio: 'inherit' });
  const files = JSON.parse(readFileSync(join(out, 'metadata.json'), 'utf8')).fileMetadata[platform];
  const id = randomUUID();
  const runtimeDir = join(repo, 'ota', platform, runtimeVersion);
  const updateDir = join(runtimeDir, id);
  const hash = bytes => createHash('sha256').update(bytes).digest('base64url');
  const key = bytes => createHash('md5').update(bytes).digest('hex');
  const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ttf: 'font/ttf', otf: 'font/otf', wav: 'audio/wav', mp3: 'audio/mpeg', json: 'application/json' };
  // Copy one exported file; assets get their extension so the server can send the right content type.
  const copy = (from, to) => {
    const bytes = readFileSync(join(out, from));
    mkdirSync(dirname(join(updateDir, to)), { recursive: true });
    writeFileSync(join(updateDir, to), bytes);
    return bytes;
  };
  const bundlePath = files.bundle.replaceAll('\\', '/');
  const bundle = copy(bundlePath, bundlePath);
  const assets = files.assets.map(asset => {
    const sourcePath = asset.path.replaceAll('\\', '/');
    const path = sourcePath + '.' + asset.ext;
    const bytes = copy(sourcePath, path);
    return { hash: hash(bytes), key: key(bytes), contentType: types[asset.ext] || 'application/octet-stream', fileExtension: '.' + asset.ext, path };
  });
  const manifest = {
    id, createdAt: new Date().toISOString(), runtimeVersion,
    launchAsset: { hash: hash(bundle), key: key(bundle), contentType: 'application/javascript', fileExtension: '.bundle', path: bundlePath },
    assets, metadata: {}, extra: { expoClient },
  };
  // Keep only this update and the one before it.
  const previous = existsSync(join(runtimeDir, 'latest.json')) ? JSON.parse(readFileSync(join(runtimeDir, 'latest.json'), 'utf8')).id : '';
  for (const entry of readdirSync(runtimeDir)) {
    if (![id, previous, 'latest.json'].includes(entry)) rmSync(join(runtimeDir, entry), { recursive: true, force: true });
  }
  writeFileSync(join(runtimeDir, 'latest.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.log(`Update ${id} for ${platform} ${runtimeVersion}: ${(bundle.length / 1e6).toFixed(1)} MB bundle, ${assets.length} assets.`);
  console.log('Commit ota/ and release the site to put it live.');
} finally {
  rmSync(out, { recursive: true, force: true });
}
