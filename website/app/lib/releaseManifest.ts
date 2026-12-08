// Bundled release manifest used as a floor for the in-app update endpoint.
// If the database config is older than the deployed website code, the newer
// bundled release wins so users are not stranded on a stale manifest.
export const BUNDLED_RELEASE_MANIFEST = {
  "version": "1.0.24",
  "versionCode": 10024,
  "releaseDate": "2026-12-08",
  "downloadUrl": "https://looknow.cyou/api/download/apk",
  "changelog": [
    "OmniSaver v1.0.24 - AdMob Ads & Reward Center",
    "Banner, interstitial and rewarded ads now live",
    "Reward Center: watch an ad to earn +3 download credits, credits stack",
    "3 free downloads, then watch an ad to unlock 3 more",
    "Pro users stay ad-free with unlimited downloads"
  ]
} as const;
