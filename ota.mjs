// Over-the-air app updates (expo-updates protocol 1), served from ota/<platform>/<runtimeVersion>/ in this repo.
// No login: these are public app bundles, the same code that ships inside the App Store build. Never put secrets in them.
// Publish with dawamkom-native/scripts/publish-ota.mjs, commit ota/ and release as usual.
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const otaRoot = resolve(fileURLToPath(new URL('./ota/', import.meta.url)));
const protocolHeaders = { 'expo-protocol-version': '1', 'expo-sfv-version': '0', 'cache-control': 'private, max-age=0' };
const fileTypes = {
  '.hbc': 'application/javascript', '.bundle': 'application/javascript', '.js': 'application/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.json': 'application/json',
};
const platforms = new Set(['ios', 'android']);

const clean = (value, pattern) => String(value ?? '').replace(pattern, '').slice(0, 64);

function latestUpdate(platform, runtimeVersion) {
  if (!platforms.has(platform) || !runtimeVersion) return null;
  try {
    const manifest = JSON.parse(readFileSync(join(otaRoot, platform, runtimeVersion, 'latest.json'), 'utf8'));
    return manifest && typeof manifest.id === 'string' && manifest.launchAsset ? manifest : null;
  } catch { return null; }
}

function publicOrigin(req) {
  if (process.env.DAWAMKOM_OTA_ORIGIN) return process.env.DAWAMKOM_OTA_ORIGIN.replace(/\/+$/, '');
  const host = clean(req.headers.host, /[^A-Za-z0-9.:-]/g);
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'http' || /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https';
  return proto + '://' + host;
}

function manifestReply(req, res) {
  const platform = clean(req.headers['expo-platform'], /[^a-z]/g);
  const runtimeVersion = clean(req.headers['expo-runtime-version'], /[^A-Za-z0-9._-]/g);
  const manifest = latestUpdate(platform, runtimeVersion);
  if (!manifest || req.headers['expo-current-update-id'] === manifest.id) {
    res.writeHead(204, protocolHeaders);
    return res.end();
  }
  const base = publicOrigin(req) + '/ota/' + platform + '/' + runtimeVersion + '/' + manifest.id + '/';
  const withUrl = ({ path, ...asset }) => ({ ...asset, url: base + path });
  const body = JSON.stringify({ ...manifest, launchAsset: withUrl(manifest.launchAsset), assets: (manifest.assets || []).map(withUrl) });
  res.writeHead(200, { ...protocolHeaders, 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  return res.end(body);
}

function fileReply(req, res, path) {
  let relative;
  try { relative = decodeURIComponent(path.slice('/ota/'.length)); } catch { relative = ''; }
  const file = resolve(otaRoot, relative);
  // Only files inside ota/, never latest.json lists or folders, and nothing with ".." or odd characters.
  if (!relative || relative.includes('..') || /[^A-Za-z0-9._\/-]/.test(relative) || !file.startsWith(otaRoot + sep) ||
      file.endsWith(sep + 'latest.json') || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    return res.end('Not found');
  }
  res.writeHead(200, {
    'content-type': fileTypes[extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': statSync(file).size,
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
  });
  if (req.method === 'HEAD') return res.end();
  return createReadStream(file).pipe(res);
}

// Returns true when the request was an update request and has been answered.
export function handleOta(req, res, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (path === '/api/ota/manifest') { manifestReply(req, res); return true; }
  if (path.startsWith('/ota/')) { fileReply(req, res, path); return true; }
  return false;
}

// The latest.json files, so the release version changes when a new update is published.
export function otaReleaseFiles() {
  const out = [];
  for (const platform of platforms) {
    const dir = join(otaRoot, platform);
    if (!existsSync(dir)) continue;
    for (const runtimeVersion of readdirSync(dir)) {
      if (existsSync(join(dir, runtimeVersion, 'latest.json'))) out.push('ota/' + platform + '/' + runtimeVersion + '/latest.json');
    }
  }
  return out;
}
