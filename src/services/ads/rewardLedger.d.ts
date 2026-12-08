export type RewardLedgerEventType =
  | 'rewarded_ad'
  | 'download_unlock'
  | 'daily_checkin'
  | 'points_redeem'
  | 'download_spend'
  | 'download_completed'
  | 'grant';

export interface RewardLedgerHistoryEntry {
  id: string;
  ts: number;
  seq: number;
  type: RewardLedgerEventType | 'migration';
  label: string;
  creditsDelta: number;
  pointsDelta: number;
}

export type RewardLedgerIntegrityStatus = 'fresh' | 'migrated_v1' | 'recovered' | 'ok';

export interface RewardLedgerState {
  version: number;
  seq: number;
  credits: number;
  points: number;
  openingCredits: number;
  openingPoints: number;
  totalCreditsGranted: number;
  totalCreditsSpent: number;
  totalPointsEarned: number;
  totalPointsSpent: number;
  totalDownloadsCompleted: number;
  history: RewardLedgerHistoryEntry[];
  recentEventIds: string[];
  lastCheckInDate: string | null;
  lastCheckInAt: number;
  lastRewardGrantAt: number;
  lastRedeemAt: number;
  counterDay: string;
  rewardedGrantsToday: number;
  createdAt: number;
  lastSeenAt: number;
  lastClockRollbackAt: number;
  integrityStatus: RewardLedgerIntegrityStatus;
  migratedFromV1: boolean;
  checksum: string;
}

export interface RewardLedgerEvent {
  id: string;
  type: RewardLedgerEventType;
  creditsDelta?: number;
  pointsDelta?: number;
  label?: string;
  recordHistory?: boolean;
}

export interface ApplyLedgerEventResult {
  state: RewardLedgerState;
  applied: boolean;
  duplicate: boolean;
  reason: string | null;
  creditsDeltaApplied: number;
  pointsDeltaApplied: number;
  nextAllowedAt?: number | null;
}

export const LEDGER_VERSION: number;
export const MAX_DOWNLOAD_CREDITS: number;
export const MAX_POINTS_BALANCE: number;
export const MAX_GRANT_CREDITS_PER_EVENT: number;
export const MAX_POINTS_DELTA_PER_EVENT: number;
export const REWARDED_GRANT_COOLDOWN_MS: number;
export const MAX_REWARDED_GRANTS_PER_DAY: number;
export const REDEEM_COOLDOWN_MS: number;
export const CHECKIN_MIN_INTERVAL_MS: number;
export const HISTORY_LIMIT: number;
export const RECENT_EVENT_ID_LIMIT: number;

export function dayKeyFor(ts: number): string;
export function isValidDayKey(value: unknown): boolean;
export function hashString(input: string): string;
export function computeLedgerChecksum(state: RewardLedgerState, salt: string): string;
export function sealLedger(state: RewardLedgerState, salt: string): RewardLedgerState;
export function createFreshLedger(args: {
  now: number;
  openingCredits: number;
  salt: string;
}): RewardLedgerState;
export function migrateV1Ledger(args: {
  creditsRaw: string | null;
  pointsRaw: string | null;
  historyRaw: string | null;
  lastCheckInRaw: string | null;
  totalDownloadsRaw: string | null;
  now: number;
  salt: string;
  defaultCredits: number;
}): { state: RewardLedgerState; cappedCredits: boolean; cappedPoints: boolean };
export function verifyLedger(
  parsed: unknown,
  salt: string | null
): { ok: boolean; reason: string | null };
export function recoverLedger(
  parsed: unknown,
  args: { now: number; salt: string; defaultCredits: number }
): RewardLedgerState;
export function effectiveNow(state: RewardLedgerState, now: number): number;
export function isClockRolledBack(state: RewardLedgerState, now: number): boolean;
export function touchLedger(
  state: RewardLedgerState,
  now: number,
  salt: string
): RewardLedgerState;
export function canCheckIn(
  state: RewardLedgerState,
  now: number
): { ok: boolean; reason: string | null; nextCheckInAt: number | null };
export function nextRewardGrantAt(state: RewardLedgerState, now: number): number | null;
export function applyLedgerEvent(
  state: RewardLedgerState,
  event: RewardLedgerEvent,
  now: number,
  salt: string
): ApplyLedgerEventResult;
