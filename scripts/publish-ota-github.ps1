param(
    [string]$RuntimeVersion = "",
    [string]$Platform = "android",
    [string]$Branch = "ota-updates"
)

$ErrorActionPreference = "Stop"

if (-not $RuntimeVersion) {
    $appJson = Get-Content "app.json" -Raw | ConvertFrom-Json
    $RuntimeVersion = $appJson.expo.version
}

Write-Host "==> 1. Export bundle Expo ($Platform, runtimeVersion=$RuntimeVersion)..."
npx expo export --platform $Platform --output-dir dist-ota --clear
if ($LASTEXITCODE -ne 0) { throw "expo export gagal" }

Write-Host "==> 2. Generate manifest.json (SHA256 Base64URL + UUID)..."
node -e @"
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const distDir = path.resolve('dist-ota');
const meta = JSON.parse(fs.readFileSync(path.join(distDir, 'metadata.json'), 'utf8'));
const appJson = JSON.parse(fs.readFileSync(path.resolve('app.json'), 'utf8'));
const platform = process.argv[1];
const runtimeVersion = process.argv[2];
const pm = meta.fileMetadata[platform];
if (!pm || !pm.bundle) throw new Error('Platform bundle tidak ditemukan di metadata.json');

function contentTypeForExt(ext) {
  const clean = (ext || '').replace(/^\./, '').toLowerCase();
  const map = {
    js: 'application/javascript', hbc: 'application/javascript', bundle: 'application/javascript',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
    ttf: 'font/ttf', otf: 'font/otf', woff2: 'font/woff2', json: 'application/json'
  };
  return map[clean] || 'application/octet-stream';
}

function makeAsset(relPath, ext, forcedContentType) {
  const norm = relPath.replace(/\\/g, '/');
  const full = path.join(distDir, norm);
  const data = fs.readFileSync(full);
  const hashBuf = crypto.createHash('sha256').update(data).digest();
  const hash = hashBuf.toString('base64url');
  const key = hashBuf.subarray(0, 16).toString('hex');
  return {
    hash,
    key,
    ...(ext && ext !== 'bundle' ? { fileExtension: '.' + ext.replace(/^\./, '') } : {}),
    contentType: forcedContentType || contentTypeForExt(ext),
    path: norm,
    _hashBuf: hashBuf
  };
}

const launch = makeAsset(pm.bundle, 'bundle', 'application/javascript');
const b = Buffer.from(launch._hashBuf.subarray(0, 16));
b[6] = (b[6] & 0x0f) | 0x40;
b[8] = (b[8] & 0x3f) | 0x80;
const hex = b.toString('hex');
const uuid = [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20,32)].join('-');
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
      version: runtimeVersion
    }
  }
};

fs.writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Manifest generated: id=' + uuid + ', assets=' + assets.length);
"@ $Platform $RuntimeVersion
if ($LASTEXITCODE -ne 0) { throw "generate manifest gagal" }

Write-Host "==> 3. Push bundle ke branch '$Branch' di GitHub..."
$remoteUrl = (git remote get-url origin).Trim()
$workDir = Join-Path $env:TEMP "ota-work-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory -Path $workDir -Force | Out-Null

try {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    git clone --depth 1 --branch $Branch $remoteUrl $workDir 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        git init $workDir 2>&1 | Out-Null
        git -C $workDir checkout -b $Branch 2>&1 | Out-Null
        git -C $workDir remote add origin $remoteUrl
    }

    $targetDir = Join-Path $workDir "$RuntimeVersion\$Platform"
    if (Test-Path $targetDir) { Remove-Item -Recurse -Force $targetDir }
    New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
    Copy-Item -Path "dist-ota\*" -Destination $targetDir -Recurse -Force

    git -C $workDir add -A
    git -C $workDir commit -m "ota: publish $Platform runtime $RuntimeVersion ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))" 2>&1 | Out-Null
    git -C $workDir push -u origin $Branch --force 2>&1 | Write-Host
    $pushExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($pushExit -ne 0) { throw "git push ke branch $Branch gagal" }
} finally {
    Remove-Item -Recurse -Force $workDir -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force "dist-ota" -ErrorAction SilentlyContinue
}

Write-Host "==> SELESAI! Bundle OTA sudah aktif di branch '$Branch' ($RuntimeVersion/$Platform)."
