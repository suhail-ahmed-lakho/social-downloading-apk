// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.22",
  "versionCode": 10022,
  "releaseDate": "2026-12-07",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.22 - Premium UI & System Upgrade",
    "Cleaner Play Store-quality screens with consistent cards, buttons, and typography",
    "Improved accessibility, touch targets, safe areas, and small-screen layouts",
    "More reliable downloads, media saving, notifications, and update checks",
    "Latest compatible Expo SDK 58 dependencies and modern file/media APIs"
  ]
} as const;
