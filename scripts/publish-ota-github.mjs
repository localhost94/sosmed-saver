#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};

const appJson = JSON.parse(fs.readFileSync(path.resolve('app.json'), 'utf8'));
const platform = getArg('--platform', 'android');
const runtimeVersion = getArg('--runtime-version', appJson.expo.version);
const branch = getArg('--branch', 'ota-updates');
const distDir = path.resolve('dist-ota');

function contentTypeForExt(ext) {
  const clean = (ext || '').replace(/^\./, '').toLowerCase();
  const map = {
    js: 'application/javascript',
    hbc: 'application/javascript',
    bundle: 'application/javascript',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    ttf: 'font/ttf',
    otf: 'font/otf',
    woff2: 'font/woff2',
    json: 'application/json',
  };
  return map[clean] || 'application/octet-stream';
}

function makeAsset(relPath, ext, forcedContentType) {
  const norm = relPath.replace(/\\/g, '/');
  const data = fs.readFileSync(path.join(distDir, norm));
  const hashBuf = crypto.createHash('sha256').update(data).digest();
  return {
    hash: hashBuf.toString('base64url'),
    key: hashBuf.subarray(0, 16).toString('hex'),
    ...(ext && ext !== 'bundle' ? { fileExtension: `.${ext.replace(/^\./, '')}` } : {}),
    contentType: forcedContentType || contentTypeForExt(ext),
    path: norm,
    _hashBuf: hashBuf,
  };
}

function uuidFromHash(hashBuf) {
  const b = Buffer.from(hashBuf.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = b.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

console.log(`==> 1. Exporting Expo bundle (${platform}, runtimeVersion=${runtimeVersion})...`);
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execFileSync(npxCmd, ['expo', 'export', '--platform', platform, '--output-dir', distDir, '--clear'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

console.log('==> 2. Generating manifest.json...');
const meta = JSON.parse(fs.readFileSync(path.join(distDir, 'metadata.json'), 'utf8'));
const pm = meta.fileMetadata?.[platform];
if (!pm?.bundle) {
  throw new Error(`Platform bundle '${platform}' not found in metadata.json`);
}

const launch = makeAsset(pm.bundle, 'bundle', 'application/javascript');
const uuid = uuidFromHash(launch._hashBuf);
delete launch._hashBuf;

const assets = (pm.assets || []).map((a) => {
  const item = makeAsset(a.path, a.ext);
  delete item._hashBuf;
  return item;
});

const manifest = {
  id: uuid,
  createdAt: new Date().toISOString(),
  runtimeVersion,
  launchAsset: launch,
  assets,
  metadata: {},
  extra: {
    expoClient: {
      name: appJson.expo.name,
      slug: appJson.expo.slug,
      version: runtimeVersion,
    },
  },
};

fs.writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Manifest ready: id=${uuid}, assets=${assets.length}`);

console.log(`==> 3. Publishing to GitHub branch '${branch}'...`);
let remoteUrl = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
if (process.env.GITHUB_TOKEN && remoteUrl.startsWith('https://github.com/')) {
  remoteUrl = remoteUrl.replace('https://github.com/', `https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/`);
}

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ota-publish-'));
try {
  try {
    execFileSync('git', ['clone', '--depth', '1', '--branch', branch, remoteUrl, workDir], {
      stdio: 'pipe',
    });
  } catch {
    execFileSync('git', ['init', workDir], { stdio: 'pipe' });
    execFileSync('git', ['-C', workDir, 'checkout', '-b', branch], { stdio: 'pipe' });
    execFileSync('git', ['-C', workDir, 'remote', 'add', 'origin', remoteUrl], { stdio: 'pipe' });
  }

  execFileSync('git', ['-C', workDir, 'config', 'user.name', 'github-actions[bot]'], { stdio: 'pipe' });
  execFileSync(
    'git',
    ['-C', workDir, 'config', 'user.email', 'github-actions[bot]@users.noreply.github.com'],
    { stdio: 'pipe' }
  );

  const targetDir = path.join(workDir, runtimeVersion, platform);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });
  fs.cpSync(distDir, targetDir, { recursive: true });

  execFileSync('git', ['-C', workDir, 'add', '-A'], { stdio: 'pipe' });
  const status = execFileSync('git', ['-C', workDir, 'status', '--porcelain'], { encoding: 'utf8' }).trim();
  if (!status) {
    console.log('==> No OTA bundle changes detected, skipping push.');
  } else {
    execFileSync(
      'git',
      ['-C', workDir, 'commit', '-m', `ota: publish ${platform} runtime ${runtimeVersion} (${uuid.slice(0, 8)})`],
      { stdio: 'pipe' }
    );
    execFileSync('git', ['-C', workDir, 'push', '-u', 'origin', branch, '--force'], {
      stdio: 'inherit',
    });
    console.log(`==> Published OTA ${runtimeVersion}/${platform} (id=${uuid}) to branch '${branch}'.`);
  }
} finally {
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.rmSync(distDir, { recursive: true, force: true });
}
