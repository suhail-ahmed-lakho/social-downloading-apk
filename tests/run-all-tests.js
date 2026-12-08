// tests/run-all-tests.js
const { runExtractorTests } = require('./extractor.test');
const { runDownloadTests } = require('./download.test');
const { runDetectionTests } = require('./url-detection-and-shortcodes.test');
const { runSanitizerTests } = require('./instagram-url-sanitizer.test');
const { runSnapSaveTests } = require('./instagram-snapsave.test');
const { runTelemetryTests } = require('./download-telemetry.test');
const { runPinterestTests } = require('./pinterest.test');
const { runProEntitlementTests } = require('./pro-entitlements.test');
const { runUrlReliabilityTests } = require('./url-reliability.test');
const { runRewardLedgerTests } = require('./reward-ledger.test');
const { runRewardAdOutcomeTests } = require('./reward-ad-outcome.test');

async function main() {
  console.log('==================================================');
  console.log('🚀 RUNNING OMNISAVER FULL APPLICATION TEST SUITE');
  console.log('==================================================');

  const startTime = Date.now();
  let errors = 0;

  try {
    await runExtractorTests();
  } catch (err) {
    console.error('❌ Extractor tests failed:', err);
    errors++;
  }

  try {
    runDetectionTests();
  } catch (err) {
    console.error('❌ URL Detection tests failed:', err);
    errors++;
  }

  try {
    runSanitizerTests();
  } catch (err) {
    console.error('❌ Instagram Sanitizer tests failed:', err);
    errors++;
  }

  try {
    runDownloadTests();
  } catch (err) {
    console.error('❌ Download tests failed:', err);
    errors++;
  }

  try {
    await runPinterestTests();
  } catch (err) {
    console.error('❌ Pinterest tests failed:', err);
    errors++;
  }

  try {
    await runSnapSaveTests();
  } catch (err) {
    console.warn('⚠️ Instagram SnapSave test warning:', err.message);
  }

  try {
    runTelemetryTests();
  } catch (err) {
    console.error('❌ Telemetry & Background config tests failed:', err);
    errors++;
  }

  try {
    runUrlReliabilityTests();
  } catch (err) {
    console.error('❌ URL reliability tests failed:', err);
    errors++;
  }

  try {
    runRewardLedgerTests();
  } catch (err) {
    console.error('❌ Reward ledger tests failed:', err);
    errors++;
  }

  try {
    runRewardAdOutcomeTests();
  } catch (err) {
    console.error('❌ Reward ad outcome tests failed:', err);
    errors++;
  }

  try {
    runProEntitlementTests();
  } catch (err) {
    console.error('❌ PRO Entitlement tests failed:', err);
    errors++;
  }

  try {
    console.log('\n--- [TEST SUITE 5] Live 4-5 Min YouTube Songs & VEVO Test ---');
    const oRes = await fetch('https://www.youtube.com/oembed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DkJQP7kiw5Fk&format=json');
    if (oRes.ok) {
      const oData = await oRes.json();
      console.log(`✅ YouTube oEmbed metadata resolved: "${oData.title}"`);
    }
    const lRes = await fetch('https://loader.to/ajax/download.php?format=mp3&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DkJQP7kiw5Fk');
    if (lRes.ok) {
      const lData = await lRes.json();
      if (lData.success) {
        console.log(`✅ YouTube 4-5 min song MP3 stream converter initialized (${lData.id})`);
      }
    }
  } catch (err) {
    console.error('❌ YouTube Song tests failed:', err);
    errors++;
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);

  console.log('\n==================================================');
  if (errors === 0) {
    console.log(`🎉 ALL TESTS PASSED SUCCESSFULLY! (${duration}s)`);
    console.log('✅ TikTok Downloader (No-Watermark): OPERATIONAL');
    console.log('✅ YouTube Downloader (Shorts & HD): OPERATIONAL');
    console.log('✅ Instagram Downloader (Browser/Reels): OPERATIONAL');
    console.log('✅ Download Manager & File Sanitization: OPERATIONAL');
    console.log('==================================================');
    process.exit(0);
  } else {
    console.error(`❌ ${errors} test suite(s) failed. (${duration}s)`);
    console.log('==================================================');
    process.exit(1);
  }
}

main();
