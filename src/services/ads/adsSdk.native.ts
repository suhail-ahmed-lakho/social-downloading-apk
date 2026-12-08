import type { GoogleMobileAdsModule } from './adsSdk';

export type { GoogleMobileAdsModule };

let cached: GoogleMobileAdsModule | null | undefined;

/** Native-only SDK load; returns null in Expo Go where the module is absent. */
export function loadAdsSdk(): GoogleMobileAdsModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('react-native-google-mobile-ads') as GoogleMobileAdsModule;
  } catch {
    cached = null;
  }
  return cached;
}
