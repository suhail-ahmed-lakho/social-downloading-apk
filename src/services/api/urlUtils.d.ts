import { PlatformType } from '../../types';

export type ExtractionErrorKind =
  | 'transient'
  | 'unknown'
  | 'private_or_unavailable'
  | 'invalid'
  | 'unsupported'
  | 'browser_required';

export interface ClassifiedExtractionError {
  kind: ExtractionErrorKind;
  retryable: boolean;
  message: string;
}

export function cleanInputUrl(input: string): string;
export function normalizeMediaUrl(input: string): string;
export function extractCandidateUrls(input: string): string[];
export function detectPlatform(url: string): PlatformType;
export function platformForHostname(hostname: string): PlatformType;
export function classifyExtractionError(error: unknown): ClassifiedExtractionError;
export function getRetryDelayMs(attempt: number, randomValue?: number): number;
