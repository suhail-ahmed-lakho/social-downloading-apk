// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.27",
  "versionCode": 10027,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.27 - Startup Crash Fix",
    "Removed the native ads SDK that crashed the app on launch",
    "Reward Center and download credits kept, downloads never blocked",
    "Instagram browser polish and new design included"
  ]
} as const;
