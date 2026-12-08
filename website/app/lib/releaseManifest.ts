// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.26",
  "versionCode": 10026,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.26 - Instagram Browser Polish",
    "3 free Instagram captures per day, then rewarded ad",
    "Cleaner Instagram browser loading and design",
    "Startup crash fix and new light/dark design"
  ]
} as const;
