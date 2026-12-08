// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.25",
  "versionCode": 10025,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.25 - Crash Fix & New Design",
    "Fixed startup crash after v1.0.24 update",
    "New clean light and dark design with profile appearance switch",
    "Instagram browser and input fixes",
    "AdMob ads and Reward Center"
  ]
} as const;
