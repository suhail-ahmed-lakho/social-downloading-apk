const assert = require('assert');
const {
  MAX_DOWNLOAD_CREDITS,
  MAX_POINTS_BALANCE,
  MAX_REWARDED_GRANTS_PER_DAY,
  REWARDED_GRANT_COOLDOWN_MS,
  createFreshLedger,
  migrateV1Ledger,
  verifyLedger,
  recoverLedger,
  applyLedgerEvent,
  canCheckIn,
  nextRewardGrantAt,
} = require('../src/services/ads/rewardLedger');

const SALT = 'test-salt-0123456789abcdef';
const T0 = new Date('2026-12-08T10:00:00').getTime();
const DAY = 24 * 3600 * 1000;

function runRewardLedgerTests() {
  console.log('\n==================================================');
  console.log('🔐 RUNNING REWARD LEDGER SECURITY TESTS');
  console.log('==================================================');

  // 1. Fresh ledger verifies; casual balance edit breaks integrity.
  let state = createFreshLedger({ now: T0, openingCredits: 3, salt: SALT });
  assert.strictEqual(verifyLedger(state, SALT).ok, true);
  const tampered = { ...state, credits: 9999 };
  assert.strictEqual(verifyLedger(tampered, SALT).ok, false, 'edited balance must fail');
  const tamperedPoints = { ...state, points: 500 };
  assert.strictEqual(verifyLedger(tamperedPoints, SALT).ok, false);
  assert.strictEqual(verifyLedger(state, 'wrong-salt-0123456789').ok, false);
  console.log('✅ Tamper detection (balance/points/salt)');

  // 2. Recovery: safe floor, downloads not blocked, seq/ids/check-in kept.
  const granted = applyLedgerEvent(
    state,
    { id: 'evt_reward_1', type: 'rewarded_ad', creditsDelta: 3, pointsDelta: 10, label: 'ad' },
    T0,
    SALT
  );
  assert.strictEqual(granted.applied, true);
  state = granted.state;
  assert.strictEqual(state.credits, 6);
  assert.strictEqual(state.seq, 1);
  const recovered = recoverLedger({ ...state, credits: 9999, lastCheckInDate: '2026-12-08' }, {
    now: T0 + 1000,
    salt: SALT,
    defaultCredits: 3,
  });
  assert.strictEqual(recovered.credits, 3, 'recovery floor = default free credits');
  assert.strictEqual(recovered.points, 0);
  assert.strictEqual(recovered.seq, 1, 'sequence preserved across recovery');
  assert.ok(recovered.recentEventIds.includes('evt_reward_1'), 'event IDs preserved');
  assert.strictEqual(recovered.lastCheckInDate, '2026-12-08');
  assert.strictEqual(verifyLedger(recovered, SALT).ok, true);
  console.log('✅ Safe-floor recovery preserves seq/IDs/check-in');

  // 3. Replay / idempotency: same event ID never double-grants.
  const replay = applyLedgerEvent(
    state,
    { id: 'evt_reward_1', type: 'rewarded_ad', creditsDelta: 3, pointsDelta: 10 },
    T0 + REWARDED_GRANT_COOLDOWN_MS + 1000,
    SALT
  );
  assert.strictEqual(replay.applied, false);
  assert.strictEqual(replay.duplicate, true);
  assert.strictEqual(replay.state.credits, 6);
  console.log('✅ Replay resistance (duplicate event ID)');

  // 4. Rewarded stacking cooldown.
  const tooSoon = applyLedgerEvent(
    state,
    { id: 'evt_reward_2', type: 'rewarded_ad', creditsDelta: 3, pointsDelta: 10 },
    T0 + 1000,
    SALT
  );
  assert.strictEqual(tooSoon.applied, false);
  assert.strictEqual(tooSoon.reason, 'reward_cooldown');
  assert.strictEqual(nextRewardGrantAt(state, T0 + 1000), T0 + REWARDED_GRANT_COOLDOWN_MS);
  const afterCooldown = applyLedgerEvent(
    state,
    { id: 'evt_reward_2', type: 'rewarded_ad', creditsDelta: 3, pointsDelta: 10 },
    T0 + REWARDED_GRANT_COOLDOWN_MS,
    SALT
  );
  assert.strictEqual(afterCooldown.applied, true);
  state = afterCooldown.state;
  console.log('✅ Rewarded grant cooldown');

  // 5. download_unlock exempt from cooldown (downloads unblocked, no ads SDK).
  const unlock = applyLedgerEvent(
    state,
    { id: 'evt_unlock_1', type: 'download_unlock', creditsDelta: 3, pointsDelta: 10 },
    T0 + REWARDED_GRANT_COOLDOWN_MS + 1,
    SALT
  );
  assert.strictEqual(unlock.applied, true);
  state = unlock.state;
  console.log('✅ download_unlock exempt from stacking cooldown');

  // 6. Daily rewarded cap.
  let capState = createFreshLedger({ now: T0, openingCredits: 0, salt: SALT });
  for (let i = 0; i < MAX_REWARDED_GRANTS_PER_DAY; i++) {
    const r = applyLedgerEvent(
      capState,
      { id: `evt_daily_${i}`, type: 'rewarded_ad', creditsDelta: 1, pointsDelta: 1 },
      T0 + i * (REWARDED_GRANT_COOLDOWN_MS + 1000),
      SALT
    );
    assert.strictEqual(r.applied, true, `grant ${i} should apply`);
    capState = r.state;
  }
  const overCap = applyLedgerEvent(
    capState,
    { id: 'evt_daily_over', type: 'rewarded_ad', creditsDelta: 1, pointsDelta: 1 },
    T0 + MAX_REWARDED_GRANTS_PER_DAY * (REWARDED_GRANT_COOLDOWN_MS + 1000),
    SALT
  );
  assert.strictEqual(overCap.applied, false);
  assert.strictEqual(overCap.reason, 'daily_reward_cap');
  // Next calendar day resets the counter.
  const nextDay = applyLedgerEvent(
    capState,
    { id: 'evt_daily_next', type: 'rewarded_ad', creditsDelta: 1, pointsDelta: 1 },
    T0 + DAY,
    SALT
  );
  assert.strictEqual(nextDay.applied, true);
  console.log('✅ Daily rewarded cap + next-day reset');

  // 7. Balance caps clamp; grant at cap rejected without eating the event.
  let rich = migrateV1Ledger({
    creditsRaw: '99999',
    pointsRaw: '99999',
    historyRaw: null,
    lastCheckInRaw: null,
    totalDownloadsRaw: '12',
    now: T0,
    salt: SALT,
    defaultCredits: 3,
  });
  assert.strictEqual(rich.state.credits, MAX_DOWNLOAD_CREDITS, 'migration caps credits');
  assert.strictEqual(rich.state.points, MAX_POINTS_BALANCE, 'migration caps points');
  assert.strictEqual(rich.cappedCredits, true);
  assert.strictEqual(rich.state.totalDownloadsCompleted, 12);
  assert.strictEqual(verifyLedger(rich.state, SALT).ok, true);
  const atCap = applyLedgerEvent(
    rich.state,
    { id: 'evt_at_cap', type: 'rewarded_ad', creditsDelta: 3, pointsDelta: 10 },
    T0 + 1000,
    SALT
  );
  assert.strictEqual(atCap.applied, false);
  assert.strictEqual(atCap.reason, 'balance_cap');
  console.log('✅ Migration caps + balance cap');

  // 8. Legit v1 balances preserved; history sanitized.
  const migrated = migrateV1Ledger({
    creditsRaw: '17',
    pointsRaw: '40',
    historyRaw: JSON.stringify([
      { id: 'rw_old_1', ts: T0 - 1000, type: 'rewarded_ad', label: 'old', creditsDelta: 3, pointsDelta: 10 },
      { id: 'bad', ts: 'x', type: 'hack', label: 42, creditsDelta: 9999, pointsDelta: 9999 },
      'garbage',
    ]),
    lastCheckInRaw: '2026-12-08',
    totalDownloadsRaw: null,
    now: T0,
    salt: SALT,
    defaultCredits: 3,
  }).state;
  assert.strictEqual(migrated.credits, 17);
  assert.strictEqual(migrated.points, 40);
  assert.strictEqual(migrated.history.length, 1, 'invalid history entries dropped');
  assert.strictEqual(canCheckIn(migrated, T0).ok, false, 'migrated check-in cannot re-claim');
  console.log('✅ v1 migration preserves legit balances, sanitizes history');

  // 9. Check-in: once per day, clock rollback cannot re-claim.
  let checkin = createFreshLedger({ now: T0, openingCredits: 3, salt: SALT });
  const claim = applyLedgerEvent(
    checkin,
    { id: 'evt_checkin_1', type: 'daily_checkin', creditsDelta: 1, pointsDelta: 5 },
    T0,
    SALT
  );
  assert.strictEqual(claim.applied, true);
  checkin = claim.state;
  const reclaim = applyLedgerEvent(
    checkin,
    { id: 'evt_checkin_2', type: 'daily_checkin', creditsDelta: 1, pointsDelta: 5 },
    T0 + 2 * 3600 * 1000,
    SALT
  );
  assert.strictEqual(reclaim.applied, false);
  assert.strictEqual(reclaim.reason, 'already_checked_in');
  // Clock rolled back a day: effective time stays at lastSeenAt.
  const rolledBack = applyLedgerEvent(
    checkin,
    { id: 'evt_checkin_3', type: 'daily_checkin', creditsDelta: 1, pointsDelta: 5 },
    T0 - DAY,
    SALT
  );
  assert.strictEqual(rolledBack.applied, false, 'rollback must not re-claim');
  const tomorrow = applyLedgerEvent(
    checkin,
    { id: 'evt_checkin_4', type: 'daily_checkin', creditsDelta: 1, pointsDelta: 5 },
    T0 + DAY,
    SALT
  );
  assert.strictEqual(tomorrow.applied, true);
  console.log('✅ Check-in once/day + clock-rollback resistance');

  // 10. Redeem: insufficient points, cooldown, points not eaten at credit cap.
  let redeemState = migrateV1Ledger({
    creditsRaw: '0',
    pointsRaw: '120',
    historyRaw: null,
    lastCheckInRaw: null,
    totalDownloadsRaw: null,
    now: T0,
    salt: SALT,
    defaultCredits: 3,
  }).state;
  const redeem1 = applyLedgerEvent(
    redeemState,
    { id: 'evt_redeem_1', type: 'points_redeem', creditsDelta: 3, pointsDelta: -50 },
    T0,
    SALT
  );
  assert.strictEqual(redeem1.applied, true);
  assert.strictEqual(redeem1.state.points, 70);
  assert.strictEqual(redeem1.state.credits, 3);
  const redeemTooSoon = applyLedgerEvent(
    redeem1.state,
    { id: 'evt_redeem_2', type: 'points_redeem', creditsDelta: 3, pointsDelta: -50 },
    T0 + 1000,
    SALT
  );
  assert.strictEqual(redeemTooSoon.reason, 'redeem_cooldown');
  const redeemReplay = applyLedgerEvent(
    redeem1.state,
    { id: 'evt_redeem_1', type: 'points_redeem', creditsDelta: 3, pointsDelta: -50 },
    T0 + 60 * 1000,
    SALT
  );
  assert.strictEqual(redeemReplay.duplicate, true);
  const poor = applyLedgerEvent(
    createFreshLedger({ now: T0, openingCredits: 3, salt: SALT }),
    { id: 'evt_redeem_3', type: 'points_redeem', creditsDelta: 3, pointsDelta: -50 },
    T0,
    SALT
  );
  assert.strictEqual(poor.reason, 'insufficient_points');
  const cappedRedeem = applyLedgerEvent(
    rich.state,
    { id: 'evt_redeem_4', type: 'points_redeem', creditsDelta: 3, pointsDelta: -50 },
    T0 + 1000,
    SALT
  );
  assert.strictEqual(cappedRedeem.applied, false);
  assert.strictEqual(cappedRedeem.state.points, MAX_POINTS_BALANCE, 'points not eaten at cap');
  console.log('✅ Redeem rules (insufficient/cooldown/replay/cap)');

  // 11. Spend: only -1, never below zero; totals reconcile after mixed flow.
  let flow = createFreshLedger({ now: T0, openingCredits: 3, salt: SALT });
  const badSpend = applyLedgerEvent(
    flow,
    { id: 'evt_spend_bad', type: 'download_spend', creditsDelta: -3, pointsDelta: 0 },
    T0,
    SALT
  );
  assert.strictEqual(badSpend.applied, false);
  for (let i = 0; i < 3; i++) {
    flow = applyLedgerEvent(
      flow,
      { id: `evt_spend_${i}`, type: 'download_spend', creditsDelta: -1, pointsDelta: 0 },
      T0 + i,
      SALT
    ).state;
  }
  assert.strictEqual(flow.credits, 0);
  const emptySpend = applyLedgerEvent(
    flow,
    { id: 'evt_spend_empty', type: 'download_spend', creditsDelta: -1, pointsDelta: 0 },
    T0 + 10,
    SALT
  );
  assert.strictEqual(emptySpend.reason, 'insufficient_credits');
  assert.strictEqual(verifyLedger(flow, SALT).ok, true, 'totals reconcile');
  assert.strictEqual(flow.seq, 3, 'monotonic sequence');
  console.log('✅ Spend rules + reconciliation + sequence');

  // 12. Oversized / malformed deltas rejected.
  const huge = applyLedgerEvent(
    flow,
    { id: 'evt_huge_1', type: 'grant', creditsDelta: 10000, pointsDelta: 0 },
    T0 + 20,
    SALT
  );
  assert.strictEqual(huge.applied, false);
  const fractional = applyLedgerEvent(
    flow,
    { id: 'evt_frac_1', type: 'grant', creditsDelta: 1.5, pointsDelta: 0 },
    T0 + 20,
    SALT
  );
  assert.strictEqual(fractional.applied, false);
  console.log('✅ Malformed/oversized deltas rejected');

  console.log('✅ All reward ledger security tests passed');
}

if (require.main === module) runRewardLedgerTests();

module.exports = { runRewardLedgerTests };
