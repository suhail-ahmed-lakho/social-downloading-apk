// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.29",
  "versionCode": 10029,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.29 - Small OTA Updates",
    "Future small fixes download as tiny updates instead of a full APK",
    "Full APK updates still used for native changes"
  ]
} as const;
