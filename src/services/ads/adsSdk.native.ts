import type { GoogleMobileAdsModule } from './adsSdk';

export type { GoogleMobileAdsModule };

/**
 * Native ads disabled: see adsSdk.ts. The Google Mobile Ads native SDK
 * crashed the app at startup (v1.0.24-v1.0.26) and was removed from the
 * APK, so there is nothing to load here.
 */
export function loadAdsSdk(): GoogleMobileAdsModule | null {
  return null;
}
