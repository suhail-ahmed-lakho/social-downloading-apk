// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.30",
  "versionCode": 10030,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.30 - Real Ads and Reward Center Fix",
    "Banner and rewarded ads enabled with reliable initialization",
    "Reward Center now clearly shows cooldown after a successful reward",
    "Background APK update downloads can resume after interruption"
  ]
} as const;
