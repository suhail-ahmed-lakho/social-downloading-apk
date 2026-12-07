const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.join(__dirname, '..');
const args = process.argv.slice(2);
const shouldPush = args.includes('--push');
const versionArg = args.find((arg) => /^\d+\.\d+\.\d+$/.test(arg));

function optionValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relativePath), 'utf8'));
}
function writeJson(relativePath, value) {
  fs.writeFileSync(path.join(rootDir, relativePath), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

const pkg = readJson('package.json');
const currentVersion = pkg.version || '1.0.0';
let newVersion = versionArg;
if (!newVersion) {
  const parts = currentVersion.split('.').map(Number);
  parts[2] = (parts[2] || 0) + 1;
  newVersion = parts.join('.');
}
const [major, minor, patch] = newVersion.split('.').map(Number);
const versionCode = major * 10000 + minor * 100 + patch;
const releaseDate = optionValue('--release-date') || new Date().toISOString().split('T')[0];
const fileSizeBytesArg = optionValue('--file-size-bytes');
const fileSizeBytes = fileSizeBytesArg ? Number(fileSizeBytesArg) : undefined;
if (fileSizeBytesArg && (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0)) {
  throw new Error('--file-size-bytes must be a positive number');
}
const changelogArg = optionValue('--changelog');
const changelog = changelogArg
  ? changelogArg.split('|').map((entry) => entry.trim()).filter(Boolean)
  : [
      `OmniSaver v${newVersion} - Premium UI & System Upgrade`,
      'Cleaner Play Store-quality screens with consistent cards, buttons, and typography',
      'Improved accessibility, touch targets, safe areas, and small-screen layouts',
      'More reliable downloads, media saving, notifications, and update checks',
      'Latest compatible Expo SDK 58 dependencies and modern file/media APIs',
    ];

const manifest = {
  version: newVersion,
  versionCode,
  releaseTitle: `OmniSaver v${newVersion} - Lakho's Team Official Release`,
  releaseDate,
  ...(fileSizeBytes
    ? { fileSize: `${(fileSizeBytes / 1024 / 1024).toFixed(1)} MB`, fileSizeBytes }
    : {}),
  mandatory: false,
  downloadUrl: 'https://looknow.cyou/api/download/apk',
  changelog,
};

pkg.version = newVersion;
writeJson('package.json', pkg);
if (fs.existsSync(path.join(rootDir, 'package-lock.json'))) {
  const lock = readJson('package-lock.json');
  lock.version = newVersion;
  if (lock.packages?.['']) lock.packages[''].version = newVersion;
  writeJson('package-lock.json', lock);
}
const appJson = readJson('app.json');
appJson.expo.version = newVersion;
if (appJson.expo.android) appJson.expo.android.versionCode = versionCode;
writeJson('app.json', appJson);
writeJson('version.json', manifest);
writeJson('website/public/version.json', manifest);

const updateConfigPath = path.join(rootDir, 'src/config/updateConfig.ts');
let updateConfig = fs.readFileSync(updateConfigPath, 'utf8');
updateConfig = updateConfig
  .replace(/export const CURRENT_APP_VERSION = ['"][^'"]+['"];/, `export const CURRENT_APP_VERSION = '${newVersion}';`)
  .replace(/export const CURRENT_VERSION_CODE = \d+;/, `export const CURRENT_VERSION_CODE = ${versionCode};`);
fs.writeFileSync(updateConfigPath, updateConfig, 'utf8');

const bundledManifest = `// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = ${JSON.stringify({ version: newVersion, versionCode, releaseDate, downloadUrl: manifest.downloadUrl, changelog }, null, 2)} as const;
`;
fs.writeFileSync(path.join(rootDir, 'website/app/lib/releaseManifest.ts'), bundledManifest, 'utf8');

console.log(`Updated OmniSaver release metadata: v${currentVersion} -> v${newVersion} (${versionCode})`);
if (!fileSizeBytes) console.log('APK file size omitted until the actual release artifact is measured.');
if (!shouldPush) {
  console.log('No git commit/tag/push performed. Re-run with --push only when ready to publish.');
  process.exit(0);
}
const releaseFiles = ['package.json','package-lock.json','app.json','version.json','website/public/version.json','website/app/lib/releaseManifest.ts','src/config/updateConfig.ts'];
execFileSync('git', ['add', '--', ...releaseFiles], { cwd: rootDir, stdio: 'inherit' });
execFileSync('git', ['commit', '-m', `Release v${newVersion} - by Lakho's team`], { cwd: rootDir, stdio: 'inherit' });
execFileSync('git', ['tag', `v${newVersion}`], { cwd: rootDir, stdio: 'inherit' });
execFileSync('git', ['push', 'origin', 'master', '--tags'], { cwd: rootDir, stdio: 'inherit' });
console.log(`Release v${newVersion} pushed with tag.`);
