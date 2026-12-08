// Versioned, integrity-checked local reward ledger (pure, dependency-free
// so unit tests can require it directly; see rewardLedger.d.ts).
//
// SECURITY MODEL / HONEST LIMITS
// ------------------------------
// This raises the bar against casual tampering and corruption: balances,
// points, history, check-in state and counters live in ONE versioned record
// with a salted checksum, monotonic sequence numbers, per-event IDs,
// idempotency, balance caps, grant cooldowns/daily caps and clock-rollback
// handling. Editing a balance in AsyncStorage breaks the checksum and the
// ledger falls back to a safe floor (default free credits, 0 points) instead
// of honouring the edited value, so downloads are never blocked.
//
// It is NOT tamper-proof: the salt and this algorithm ship on the device, so
// a determined attacker with root / a patched APK can recompute checksums or
// bypass the code entirely. Real authority requires the server wallet
// (website repo: app/lib/rewardWallet.ts) plus AdMob server-side verification
// (SSV) for rewarded grants. Until that is deployed and the app is switched
// to server-authoritative balances, treat local credits as low-value,
// in-app-only entitlements (no cash value).

const LEDGER_VERSION = 2;
const MAX_DOWNLOAD_CREDITS = 60;
const MAX_POINTS_BALANCE = 1000;
const MAX_GRANT_CREDITS_PER_EVENT = 20;
const MAX_POINTS_DELTA_PER_EVENT = 100;
const REWARDED_GRANT_COOLDOWN_MS = 30 * 1000;
const MAX_REWARDED_GRANTS_PER_DAY = 20;
const REDEEM_COOLDOWN_MS = 5 * 1000;
// Once-per-calendar-day is the real check-in limit; this small minimum
// interval only slows rapid clock-hopping between claims.
const CHECKIN_MIN_INTERVAL_MS = 60 * 60 * 1000;
const HISTORY_LIMIT = 50;
const RECENT_EVENT_ID_LIMIT = 100;
const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;

const EVENT_TYPES = new Set([
  'rewarded_ad',
  'download_unlock',
  'daily_checkin',
  'points_redeem',
  'download_spend',
  'download_completed',
  'grant',
]);

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function clampInt(value, min, max) {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : min;
  return Math.min(max, Math.max(min, n));
}

/** Local calendar day key, e.g. 2026-12-08. Lexicographically sortable. */
function dayKeyFor(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function isValidDayKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// Two independent FNV-1a passes (different seeds) + avalanche mix. This is an
// integrity checksum against casual edits/corruption, not a cryptographic MAC.
function hashString(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x7feb352d);
  h1 ^= h1 >>> 15;
  h2 ^= h2 >>> 16;
  h2 = Math.imul(h2, 0x846ca68b);
  h2 ^= h2 >>> 13;
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function canonicalPayload(state) {
  // Fixed field order; checksum itself excluded.
  return JSON.stringify([
    state.version,
    state.seq,
    state.credits,
    state.points,
    state.openingCredits,
    state.openingPoints,
    state.totalCreditsGranted,
    state.totalCreditsSpent,
    state.totalPointsEarned,
    state.totalPointsSpent,
    state.totalDownloadsCompleted,
    state.history,
    state.recentEventIds,
    state.lastCheckInDate,
    state.lastCheckInAt,
    state.lastRewardGrantAt,
    state.lastRedeemAt,
    state.counterDay,
    state.rewardedGrantsToday,
    state.createdAt,
    state.lastSeenAt,
    state.lastClockRollbackAt,
    state.integrityStatus,
    state.migratedFromV1,
  ]);
}

function computeLedgerChecksum(state, salt) {
  return hashString(`${salt}|${canonicalPayload(state)}`);
}

function sealLedger(state, salt) {
  return { ...state, checksum: computeLedgerChecksum(state, salt) };
}

function baseState(now, openingCredits, openingPoints, integrityStatus) {
  return {
    version: LEDGER_VERSION,
    seq: 0,
    credits: openingCredits,
    points: openingPoints,
    openingCredits,
    openingPoints,
    totalCreditsGranted: 0,
    totalCreditsSpent: 0,
    totalPointsEarned: 0,
    totalPointsSpent: 0,
    totalDownloadsCompleted: 0,
    history: [],
    recentEventIds: [],
    lastCheckInDate: null,
    lastCheckInAt: 0,
    lastRewardGrantAt: 0,
    lastRedeemAt: 0,
    counterDay: dayKeyFor(now),
    rewardedGrantsToday: 0,
    createdAt: now,
    lastSeenAt: now,
    lastClockRollbackAt: 0,
    integrityStatus,
    migratedFromV1: false,
    checksum: '',
  };
}

function createFreshLedger({ now, openingCredits, salt }) {
  const opening = clampInt(openingCredits, 0, MAX_DOWNLOAD_CREDITS);
  return sealLedger(baseState(now, opening, 0, 'fresh'), salt);
}

function sanitizeHistoryEntry(entry, now) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.id !== 'string' || entry.id.length === 0 || entry.id.length > 128) return null;
  if (!EVENT_TYPES.has(entry.type) && entry.type !== 'migration') return null;
  const ts =
    typeof entry.ts === 'number' && Number.isFinite(entry.ts) && entry.ts > 0
      ? Math.min(Math.floor(entry.ts), now + CLOCK_ROLLBACK_TOLERANCE_MS)
      : now;
  return {
    id: entry.id,
    ts,
    seq: isInt(entry.seq) && entry.seq >= 0 ? entry.seq : 0,
    type: entry.type,
    label: typeof entry.label === 'string' ? entry.label.slice(0, 120) : '',
    creditsDelta: clampInt(entry.creditsDelta, -MAX_DOWNLOAD_CREDITS, MAX_DOWNLOAD_CREDITS),
    pointsDelta: clampInt(entry.pointsDelta, -MAX_POINTS_BALANCE, MAX_POINTS_BALANCE),
  };
}

/**
 * Migrate the v1 AsyncStorage keys (plain-text balances) into a v2 ledger.
 * Balances are capped so a previously tampered v1 value cannot carry an
 * absurd balance forward; legitimate stacked balances under the caps are
 * preserved. Caller must delete the v1 keys after persisting v2, otherwise
 * deleting v2 would re-migrate (and re-grant) the old balance.
 */
function migrateV1Ledger({
  creditsRaw,
  pointsRaw,
  historyRaw,
  lastCheckInRaw,
  totalDownloadsRaw,
  now,
  salt,
  defaultCredits,
}) {
  const parsedCredits = creditsRaw == null ? NaN : parseInt(creditsRaw, 10);
  const rawCredits = Number.isFinite(parsedCredits)
    ? parsedCredits
    : clampInt(defaultCredits, 0, MAX_DOWNLOAD_CREDITS);
  const credits = clampInt(rawCredits, 0, MAX_DOWNLOAD_CREDITS);
  const parsedPoints = pointsRaw == null ? NaN : parseInt(pointsRaw, 10);
  const rawPoints = Number.isFinite(parsedPoints) ? parsedPoints : 0;
  const points = clampInt(rawPoints, 0, MAX_POINTS_BALANCE);

  let history = [];
  if (historyRaw) {
    try {
      const parsed = JSON.parse(historyRaw);
      if (Array.isArray(parsed)) {
        history = parsed
          .map((entry) => sanitizeHistoryEntry(entry, now))
          .filter(Boolean)
          .slice(0, HISTORY_LIMIT);
      }
    } catch {}
  }

  const state = baseState(now, credits, points, 'migrated_v1');
  state.history = history;
  state.recentEventIds = history.map((entry) => entry.id).slice(0, RECENT_EVENT_ID_LIMIT);
  state.lastCheckInDate = isValidDayKey(lastCheckInRaw) ? lastCheckInRaw : null;
  // Exact v1 check-in time is unknown; if it was today, anchor the minimum
  // interval at migration time so migration cannot be used to re-claim.
  state.lastCheckInAt = state.lastCheckInDate === dayKeyFor(now) ? now : 0;
  const parsedDownloads = totalDownloadsRaw == null ? NaN : parseInt(totalDownloadsRaw, 10);
  state.totalDownloadsCompleted = Number.isFinite(parsedDownloads)
    ? clampInt(parsedDownloads, 0, 1000000)
    : 0;
  state.migratedFromV1 = true;
  return {
    state: sealLedger(state, salt),
    cappedCredits: rawCredits > MAX_DOWNLOAD_CREDITS,
    cappedPoints: rawPoints > MAX_POINTS_BALANCE,
  };
}

function verifyLedger(parsed, salt) {
  const fail = (reason) => ({ ok: false, reason });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('not_an_object');
  if (parsed.version !== LEDGER_VERSION) return fail('bad_version');
  if (typeof salt !== 'string' || salt.length < 16) return fail('missing_salt');
  if (typeof parsed.checksum !== 'string') return fail('missing_checksum');

  const intFields = [
    'seq',
    'credits',
    'points',
    'openingCredits',
    'openingPoints',
    'totalCreditsGranted',
    'totalCreditsSpent',
    'totalPointsEarned',
    'totalPointsSpent',
    'totalDownloadsCompleted',
    'lastCheckInAt',
    'lastRewardGrantAt',
    'lastRedeemAt',
    'rewardedGrantsToday',
    'createdAt',
    'lastSeenAt',
    'lastClockRollbackAt',
  ];
  for (const field of intFields) {
    if (!isInt(parsed[field]) || parsed[field] < 0) return fail(`bad_field:${field}`);
  }
  if (parsed.credits > MAX_DOWNLOAD_CREDITS) return fail('credits_over_cap');
  if (parsed.points > MAX_POINTS_BALANCE) return fail('points_over_cap');
  if (parsed.openingCredits > MAX_DOWNLOAD_CREDITS) return fail('opening_credits_over_cap');
  if (parsed.openingPoints > MAX_POINTS_BALANCE) return fail('opening_points_over_cap');
  if (parsed.rewardedGrantsToday > MAX_REWARDED_GRANTS_PER_DAY) return fail('daily_cap_exceeded');
  if (!isValidDayKey(parsed.counterDay)) return fail('bad_counter_day');
  if (parsed.lastCheckInDate !== null && !isValidDayKey(parsed.lastCheckInDate)) {
    return fail('bad_checkin_date');
  }
  if (!Array.isArray(parsed.history) || parsed.history.length > HISTORY_LIMIT) {
    return fail('bad_history');
  }
  if (
    !Array.isArray(parsed.recentEventIds) ||
    parsed.recentEventIds.length > RECENT_EVENT_ID_LIMIT ||
    parsed.recentEventIds.some((id) => typeof id !== 'string' || id.length === 0 || id.length > 128)
  ) {
    return fail('bad_recent_event_ids');
  }
  if (new Set(parsed.recentEventIds).size !== parsed.recentEventIds.length) {
    return fail('duplicate_recent_event_ids');
  }
  for (const entry of parsed.history) {
    const clean = sanitizeHistoryEntry(entry, Math.max(parsed.lastSeenAt, entry?.ts || 0));
    if (!clean) return fail('bad_history_entry');
    if (clean.seq > parsed.seq) return fail('history_seq_ahead');
  }
  // Balance must reconcile with opening balance + lifetime totals.
  if (
    parsed.credits !==
    parsed.openingCredits + parsed.totalCreditsGranted - parsed.totalCreditsSpent
  ) {
    return fail('credits_do_not_reconcile');
  }
  if (
    parsed.points !== parsed.openingPoints + parsed.totalPointsEarned - parsed.totalPointsSpent
  ) {
    return fail('points_do_not_reconcile');
  }
  if (computeLedgerChecksum(parsed, salt) !== parsed.checksum) return fail('checksum_mismatch');
  return { ok: true, reason: null };
}

/**
 * Safe-floor recovery after tamper/corruption: never honour the suspect
 * balance, but never block downloads either. Sequence, recent event IDs,
 * check-in date and last-seen clock are preserved (keeping them can only
 * prevent replays/re-claims, never grant anything).
 */
function recoverLedger(parsed, { now, salt, defaultCredits }) {
  const opening = clampInt(defaultCredits, 0, MAX_DOWNLOAD_CREDITS);
  const state = baseState(now, opening, 0, 'recovered');
  if (parsed && typeof parsed === 'object') {
    if (isInt(parsed.seq) && parsed.seq >= 0 && parsed.seq <= 100000000) state.seq = parsed.seq;
    if (Array.isArray(parsed.recentEventIds)) {
      state.recentEventIds = [
        ...new Set(
          parsed.recentEventIds.filter(
            (id) => typeof id === 'string' && id.length > 0 && id.length <= 128
          )
        ),
      ].slice(0, RECENT_EVENT_ID_LIMIT);
    }
    if (isValidDayKey(parsed.lastCheckInDate)) state.lastCheckInDate = parsed.lastCheckInDate;
    if (isInt(parsed.lastCheckInAt) && parsed.lastCheckInAt > 0) {
      state.lastCheckInAt = Math.min(parsed.lastCheckInAt, now + CLOCK_ROLLBACK_TOLERANCE_MS);
    }
    if (isInt(parsed.lastSeenAt) && parsed.lastSeenAt > 0) {
      state.lastSeenAt = Math.max(now, Math.min(parsed.lastSeenAt, now + 366 * 24 * 3600 * 1000));
    }
    if (isInt(parsed.totalDownloadsCompleted)) {
      state.totalDownloadsCompleted = clampInt(parsed.totalDownloadsCompleted, 0, 1000000);
    }
    state.migratedFromV1 = parsed.migratedFromV1 === true;
    state.createdAt =
      isInt(parsed.createdAt) && parsed.createdAt > 0 ? Math.min(parsed.createdAt, now) : now;
  }
  state.counterDay = dayKeyFor(state.lastSeenAt);
  return sealLedger(state, salt);
}

/** Wall clock can move backwards; ledger time never does. */
function effectiveNow(state, now) {
  return Math.max(now, state.lastSeenAt || 0);
}

function isClockRolledBack(state, now) {
  return now < (state.lastSeenAt || 0) - CLOCK_ROLLBACK_TOLERANCE_MS;
}

function cloneState(state) {
  return {
    ...state,
    history: state.history.map((entry) => ({ ...entry })),
    recentEventIds: [...state.recentEventIds],
  };
}

/** Advance lastSeenAt (and flag rollback) on load. Returns sealed state. */
function touchLedger(state, now, salt) {
  const next = cloneState(state);
  if (isClockRolledBack(next, now)) next.lastClockRollbackAt = next.lastSeenAt;
  next.lastSeenAt = effectiveNow(next, now);
  const day = dayKeyFor(next.lastSeenAt);
  if (day > next.counterDay) {
    next.counterDay = day;
    next.rewardedGrantsToday = 0;
  }
  return sealLedger(next, salt);
}

function canCheckIn(state, now) {
  const eff = effectiveNow(state, now);
  const today = dayKeyFor(eff);
  // Strictly-after comparison: a rolled-back clock can never re-claim a
  // day that was already claimed (or a future day claimed by clock-hopping).
  if (state.lastCheckInDate && today <= state.lastCheckInDate) {
    return { ok: false, reason: 'already_checked_in', nextCheckInAt: null };
  }
  if (state.lastCheckInAt > 0 && eff - state.lastCheckInAt < CHECKIN_MIN_INTERVAL_MS) {
    return {
      ok: false,
      reason: 'checkin_cooldown',
      nextCheckInAt: state.lastCheckInAt + CHECKIN_MIN_INTERVAL_MS,
    };
  }
  return { ok: true, reason: null, nextCheckInAt: null };
}

function nextRewardGrantAt(state, now) {
  const eff = effectiveNow(state, now);
  if (state.counterDay === dayKeyFor(eff) && state.rewardedGrantsToday >= MAX_REWARDED_GRANTS_PER_DAY) {
    return null; // daily cap reached; available next calendar day
  }
  if (state.lastRewardGrantAt > 0 && eff - state.lastRewardGrantAt < REWARDED_GRANT_COOLDOWN_MS) {
    return state.lastRewardGrantAt + REWARDED_GRANT_COOLDOWN_MS;
  }
  return eff;
}

/**
 * Apply one ledger event. Pure: returns a new sealed state when applied,
 * the original state otherwise. Replays (same event id) never double-grant.
 */
function applyLedgerEvent(state, event, now, salt) {
  const reject = (reason, extra = {}) => ({
    state,
    applied: false,
    duplicate: reason === 'duplicate_event',
    reason,
    creditsDeltaApplied: 0,
    pointsDeltaApplied: 0,
    ...extra,
  });

  if (!event || typeof event !== 'object') return reject('bad_event');
  if (typeof event.id !== 'string' || event.id.length < 8 || event.id.length > 128) {
    return reject('bad_event_id');
  }
  if (!EVENT_TYPES.has(event.type)) return reject('bad_event_type');
  if (state.recentEventIds.includes(event.id)) return reject('duplicate_event');

  const creditsDelta = event.creditsDelta ?? 0;
  const pointsDelta = event.pointsDelta ?? 0;
  if (!isInt(creditsDelta) || Math.abs(creditsDelta) > MAX_GRANT_CREDITS_PER_EVENT) {
    return reject('bad_credits_delta');
  }
  if (!isInt(pointsDelta) || Math.abs(pointsDelta) > MAX_POINTS_DELTA_PER_EVENT) {
    return reject('bad_points_delta');
  }

  const eff = effectiveNow(state, now);
  const today = dayKeyFor(eff);
  const next = cloneState(state);
  if (isClockRolledBack(state, now)) next.lastClockRollbackAt = state.lastSeenAt;
  next.lastSeenAt = eff;
  if (today > next.counterDay) {
    next.counterDay = today;
    next.rewardedGrantsToday = 0;
  }

  // Type-specific rules. 'download_unlock' (grant-on-demand when credits hit
  // zero) is deliberately exempt from cooldown/daily cap so downloads stay
  // unblocked while the native ads SDK is removed; it is still capped,
  // sequenced and idempotent. Stacking grants ('rewarded_ad') are limited.
  if (event.type === 'rewarded_ad') {
    if (creditsDelta <= 0) return reject('bad_credits_delta');
    if (next.rewardedGrantsToday >= MAX_REWARDED_GRANTS_PER_DAY) {
      return reject('daily_reward_cap', { nextAllowedAt: null });
    }
    if (
      next.lastRewardGrantAt > 0 &&
      eff - next.lastRewardGrantAt < REWARDED_GRANT_COOLDOWN_MS
    ) {
      return reject('reward_cooldown', {
        nextAllowedAt: next.lastRewardGrantAt + REWARDED_GRANT_COOLDOWN_MS,
      });
    }
  }
  if (event.type === 'daily_checkin') {
    const check = canCheckIn(next, eff);
    if (!check.ok) return reject(check.reason, { nextAllowedAt: check.nextCheckInAt });
    if (creditsDelta < 0 || creditsDelta > 5 || pointsDelta < 0) return reject('bad_checkin_delta');
  }
  if (event.type === 'points_redeem') {
    if (pointsDelta >= 0 || creditsDelta <= 0) return reject('bad_redeem_delta');
    if (next.points + pointsDelta < 0) return reject('insufficient_points');
    if (next.lastRedeemAt > 0 && eff - next.lastRedeemAt < REDEEM_COOLDOWN_MS) {
      return reject('redeem_cooldown', { nextAllowedAt: next.lastRedeemAt + REDEEM_COOLDOWN_MS });
    }
  }
  if (event.type === 'download_spend') {
    if (creditsDelta !== -1 || pointsDelta !== 0) return reject('bad_spend_delta');
    if (next.credits < 1) return reject('insufficient_credits');
  }
  if (event.type === 'download_completed' && (creditsDelta !== 0 || pointsDelta !== 0)) {
    return reject('bad_completed_delta');
  }

  const newCredits = clampInt(next.credits + creditsDelta, 0, MAX_DOWNLOAD_CREDITS);
  const newPoints = clampInt(next.points + pointsDelta, 0, MAX_POINTS_BALANCE);
  const creditsDeltaApplied = newCredits - next.credits;
  const pointsDeltaApplied = newPoints - next.points;
  const isGrant = creditsDelta > 0 || pointsDelta > 0;
  if (isGrant && creditsDeltaApplied === 0 && pointsDeltaApplied === 0) {
    return reject('balance_cap');
  }
  // A redeem must actually spend the points even if credits are capped;
  // refuse instead of silently eating points for zero credits.
  if (event.type === 'points_redeem' && creditsDeltaApplied === 0) {
    return reject('balance_cap');
  }

  next.credits = newCredits;
  next.points = newPoints;
  if (creditsDeltaApplied > 0) next.totalCreditsGranted += creditsDeltaApplied;
  if (creditsDeltaApplied < 0) next.totalCreditsSpent += -creditsDeltaApplied;
  if (pointsDeltaApplied > 0) next.totalPointsEarned += pointsDeltaApplied;
  if (pointsDeltaApplied < 0) next.totalPointsSpent += -pointsDeltaApplied;
  next.seq += 1;
  next.recentEventIds = [event.id, ...next.recentEventIds].slice(0, RECENT_EVENT_ID_LIMIT);

  if (event.type === 'rewarded_ad') {
    next.lastRewardGrantAt = eff;
    next.rewardedGrantsToday += 1;
  }
  if (event.type === 'daily_checkin') {
    next.lastCheckInDate = today;
    next.lastCheckInAt = eff;
  }
  if (event.type === 'points_redeem') next.lastRedeemAt = eff;
  if (event.type === 'download_completed') {
    next.totalDownloadsCompleted = clampInt(next.totalDownloadsCompleted + 1, 0, 1000000);
  }

  if (event.recordHistory !== false && event.type !== 'download_spend' && event.type !== 'download_completed') {
    next.history = [
      {
        id: event.id,
        ts: eff,
        seq: next.seq,
        type: event.type,
        label: typeof event.label === 'string' ? event.label.slice(0, 120) : '',
        creditsDelta: creditsDeltaApplied,
        pointsDelta: pointsDeltaApplied,
      },
      ...next.history,
    ].slice(0, HISTORY_LIMIT);
  }

  return {
    state: sealLedger(next, salt),
    applied: true,
    duplicate: false,
    reason: null,
    creditsDeltaApplied,
    pointsDeltaApplied,
  };
}

module.exports = {
  LEDGER_VERSION,
  MAX_DOWNLOAD_CREDITS,
  MAX_POINTS_BALANCE,
  MAX_GRANT_CREDITS_PER_EVENT,
  MAX_POINTS_DELTA_PER_EVENT,
  REWARDED_GRANT_COOLDOWN_MS,
  MAX_REWARDED_GRANTS_PER_DAY,
  REDEEM_COOLDOWN_MS,
  CHECKIN_MIN_INTERVAL_MS,
  HISTORY_LIMIT,
  RECENT_EVENT_ID_LIMIT,
  dayKeyFor,
  isValidDayKey,
  hashString,
  computeLedgerChecksum,
  sealLedger,
  createFreshLedger,
  migrateV1Ledger,
  verifyLedger,
  recoverLedger,
  effectiveNow,
  isClockRolledBack,
  touchLedger,
  canCheckIn,
  nextRewardGrantAt,
  applyLedgerEvent,
};
