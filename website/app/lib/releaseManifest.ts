// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.28",
  "versionCode": 10028,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.28 - Icon, Reward Center and Theme Polish",
    "Launcher icon now matches the teal in-app theme",
    "Reward Center polished with stronger credit protection",
    "Light-mode text contrast fixed",
    "Theme switching stays on the same profile screen"
  ]
} as const;
