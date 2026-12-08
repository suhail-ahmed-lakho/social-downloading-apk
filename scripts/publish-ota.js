#!/usr/bin/env node
/**
 * Publish a small JS/UI OTA update to the self-hosted Expo Updates
 * server on looknow.cyou.
 *
 * Usage:
 *   node scripts/publish-ota.js --message "Fix profile text" \
 *     [--website-dir ../webiste-saas-social] \
 *     [--private-key <path to private-key.pem>] [--skip-export]
 *
 * What it does:
 *   1. Exports the Android JS bundle + assets (expo export).
 *   2. Copies bundle/assets into <website>/public/ota/<updateId>/
 *      (immutable, content-addressed by the manifest hashes).
 *   3. Builds an Expo Updates protocol v1 manifest, signs it with
 *      the OTA private key (RSA-SHA256), and writes
 *      <website>/app/lib/otaManifest.ts with manifest + signature.
 *   4. Prints the exact website files to push/deploy.
 *
 * The private key must NEVER be committed. Default location is the
 * private playbook folder next to the app repo checkout; override
 * with --private-key or OMNISAVER_OTA_PRIVATE_KEY.
 *
 * Only JS/UI changes belong in OTA. Native changes (icon, SDK,
 * permissions, native modules) require a full APK release and a
 * runtimeVersion bump in app.json.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const rootDir = path.join(__dirname, '..');
const args = process.argv.slice(2);
function optionValue(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

const message = optionValue('--message') || 'OmniSaver small update';
const websiteDir = path.resolve(
  rootDir,
  optionValue('--website-dir') || '../webiste-saas-social'
);
const privateKeyPath =
  optionValue('--private-key') ||
  process.env.OMNISAVER_OTA_PRIVATE_KEY ||
  path.join(
    rootDir,
    '..',
    '..',
    'goals',
    'omnisaver-app-upgrade',
    'hidden_files',
    'ota-keys',
    'private-key.pem'
  );

if (!fs.existsSync(privateKeyPath)) {
  throw new Error(
    `OTA private key not found at ${privateKeyPath}. Pass --private-key or set OMNISAVER_OTA_PRIVATE_KEY.`
  );
}
if (!fs.existsSync(path.join(websiteDir, 'package.json'))) {
  throw new Error(`Website repo not found at ${websiteDir}. Pass --website-dir.`);
}

const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'));
const runtimeVersion = appJson.expo.runtimeVersion;
if (typeof runtimeVersion !== 'string' || !runtimeVersion) {
  throw new Error('app.json expo.runtimeVersion must be a literal string for self-hosted OTA.');
}
const appVersion = appJson.expo.version;

const exportDir = path.join(rootDir, '.ota-export');
if (!args.includes('--skip-export')) {
  fs.rmSync(exportDir, { recursive: true, force: true });
  execFileSync(
    'npx',
    ['expo', 'export', '--platform', 'android', '--output-dir', exportDir],
    { cwd: rootDir, stdio: 'inherit' }
  );
}
const metadata = JSON.parse(
  fs.readFileSync(path.join(exportDir, 'metadata.json'), 'utf8')
);
const android = metadata.fileMetadata.android;
if (!android || !android.bundle) throw new Error('Android bundle missing in export metadata.');

const updateId = crypto.randomUUID();
const createdAt = new Date().toISOString();
const publicOtaDir = path.join(websiteDir, 'public', 'ota', updateId);
fs.mkdirSync(publicOtaDir, { recursive: true });

const CONTENT_TYPES = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  json: 'application/json',
};

function sha256Base64Url(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('base64url');
}
function md5Hex(buffer) {
  return crypto.createHash('md5').update(buffer).digest('hex');
}

let totalBytes = 0;
function publishAsset(sourcePath, ext, isLaunchAsset) {
  const buffer = fs.readFileSync(sourcePath);
  totalBytes += buffer.length;
  const fileName = isLaunchAsset ? 'bundle.hbc' : `${md5Hex(buffer)}.${ext}`;
  fs.writeFileSync(path.join(publicOtaDir, fileName), buffer);
  return {
    hash: sha256Base64Url(buffer),
    key: isLaunchAsset ? md5Hex(buffer) : path.basename(sourcePath),
    contentType: isLaunchAsset
      ? 'application/javascript'
      : CONTENT_TYPES[ext] || 'application/octet-stream',
    ...(isLaunchAsset ? {} : { fileExtension: `.${ext}` }),
    url: `https://looknow.cyou/ota/${updateId}/${fileName}`,
  };
}

const launchAsset = publishAsset(path.join(exportDir, android.bundle), 'hbc', true);
const assets = (android.assets || []).map((asset) =>
  publishAsset(path.join(exportDir, asset.path), asset.ext, false)
);

const manifest = {
  id: updateId,
  createdAt,
  runtimeVersion,
  launchAsset,
  assets,
  metadata: { channel: 'production', message },
  extra: { appVersion, message },
};
const manifestJson = JSON.stringify(manifest);
const signature = crypto
  .sign('sha256', Buffer.from(manifestJson, 'utf8'), {
    key: fs.readFileSync(privateKeyPath, 'utf8'),
    padding: crypto.constants.RSA_PKCS1_PADDING,
  })
  .toString('base64');

const libDir = path.join(websiteDir, 'app', 'lib');
fs.mkdirSync(libDir, { recursive: true });
const directiveJson = JSON.stringify({ type: 'noUpdateAvailable' });
const directiveSignature = crypto
  .sign('sha256', Buffer.from(directiveJson, 'utf8'), {
    key: fs.readFileSync(privateKeyPath, 'utf8'),
    padding: crypto.constants.RSA_PKCS1_PADDING,
  })
  .toString('base64');

const config = `// Generated by OmniSaver scripts/publish-ota.js — do not edit by hand.
// Self-hosted Expo Updates (protocol v1) latest production update.
export const OTA_LATEST_UPDATE = {
  channel: 'production',
  platform: 'android',
  runtimeVersion: ${JSON.stringify(runtimeVersion)},
  manifestJson: ${JSON.stringify(manifestJson)},
  signature: ${JSON.stringify(signature)},
  directiveSignature: ${JSON.stringify(directiveSignature)},
} as const;
`;
fs.writeFileSync(path.join(libDir, 'otaManifest.ts'), config, 'utf8');

console.log(`OTA update ${updateId} prepared for runtimeVersion ${runtimeVersion}`);
console.log(`Bundle+assets total: ${(totalBytes / 1024 / 1024).toFixed(2)} MB (${totalBytes} bytes)`);
console.log('Push/deploy these website files:');
console.log(`  app/lib/otaManifest.ts`);
console.log(`  public/ota/${updateId}/ (${assets.length + 1} files)`);
console.log('After deploy, verify: GET https://looknow.cyou/api/ota/manifest');
console.log('with headers expo-protocol-version: 1, expo-platform: android,');
console.log(`expo-runtime-version: ${runtimeVersion}, expo-channel-name: production`);
