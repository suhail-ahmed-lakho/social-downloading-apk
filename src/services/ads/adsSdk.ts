/**
 * Native ads are DISABLED in this build.
 *
 * react-native-google-mobile-ads (Google Mobile Ads SDK 25.5) caused a
 * native startup crash ("OmniSaver keeps stopping") on Suhail's device in
 * v1.0.24-v1.0.26: the SDK's MobileAdsInitProvider runs before any JS, so
 * JS-level guards/deferred initialize() cannot prevent it. The dependency
 * and its Expo plugin were removed from the APK entirely; every ads entry
 * point now sees a null SDK and falls back gracefully (downloads are never
 * blocked, Reward Center credits still work).
 *
 * Re-enable only after verifying a fixed SDK version on a real device.
 */
export type GoogleMobileAdsModule = any;

export function loadAdsSdk(): GoogleMobileAdsModule | null {
  return null;
}
