// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.23",
  "versionCode": 10023,
  "releaseDate": "2026-12-07",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.23 - UI Fixes & Download Reliability",
    "Premium themed dialogs replace old gray system alerts",
    "Fixed Saved filter chips stretching on empty categories",
    "Cleaner bottom navigation and Instagram browser with login guidance",
    "In-app update download with real MB, percent and speed, resume on retry, no repeat downloads"
]
} as const;
