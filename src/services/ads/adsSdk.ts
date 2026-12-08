/**
 * Web/default stub: the native AdMob SDK must never be bundled for web
 * (Metro statically follows require() literals). Metro picks
 * adsSdk.native.ts on Android/iOS and this file everywhere else.
 */
export type GoogleMobileAdsModule = typeof import('react-native-google-mobile-ads');

export function loadAdsSdk(): GoogleMobileAdsModule | null {
  return null;
}
