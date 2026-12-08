const assert = require('assert');
const fs = require('fs');
const path = require('path');

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
}

function runRewardAdOutcomeTests() {
  console.log('\n==================================================');
  console.log('🎁 RUNNING REWARD AD OUTCOME UX TESTS');
  console.log('==================================================');

  const adManager = read('src/services/ads/adManager.ts');
  const rewardCenter = read('src/components/RewardCenterScreen.tsx');

  // Structured outcomes: cooldown/caps/closed-early must stay distinguishable.
  for (const status of [
    'success',
    'pro',
    'closed_early',
    'reward_cooldown',
    'daily_cap',
    'balance_cap',
    'not_applied',
  ]) {
    assert.ok(adManager.includes(`status: '${status}'`), `missing outcome status ${status}`);
    assert.ok(rewardCenter.includes(`case '${status}'`), `missing UI mapping for ${status}`);
  }
  assert.ok(adManager.includes('retryAfterSeconds'), 'cooldown must expose remaining seconds');
  assert.ok(adManager.includes('fallbackUsed'), 'unavailable-ad fallback must be distinguishable');

  // The misleading generic mapping is gone: only an actual early close may
  // say the ad was closed before the reward.
  assert.ok(!rewardCenter.includes('const granted = await ads.watchAdForCredits()'));
  assert.strictEqual(
    (rewardCenter.match(/closed before the reward/g) || []).length,
    1,
    'closed-before-reward copy must appear only for closed_early'
  );
  assert.ok(rewardCenter.includes('Reward already added'));
  assert.ok(rewardCenter.includes('next rewarded ad will be available in'));
  assert.ok(rewardCenter.includes('Daily reward limit reached'));
  assert.ok(rewardCenter.includes('Credit balance full'));

  // Button shows the anti-abuse cooldown instead of inviting a misleading tap.
  assert.ok(rewardCenter.includes('Next ad in ${cooldownRemainingSeconds}s'));
  assert.ok(rewardCenter.includes('Your last reward was added to your balance'));
  assert.ok(rewardCenter.includes('rewardCooldownActive'));

  // Real release guards: +3 default is not driven by interstitial interval,
  // and forced Google test ads are not compiled into production behavior.
  assert.ok(adManager.includes('const raw = cfg?.downloadsPerRewardedAd;'));
  assert.ok(!adManager.includes('cfg?.downloadsPerRewardedAd ?? cfg?.interstitialInterval'));
  assert.ok(!adManager.includes('TEST BUILD ONLY'));
  assert.ok(!/return \(\s*true \|\|/.test(adManager), 'forced TestIds must be removed');

  console.log('✅ Reward outcomes, cooldown copy/countdown, +3 and real-ads guards');
}

module.exports = { runRewardAdOutcomeTests };
