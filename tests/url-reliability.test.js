const assert = require('assert');
const {
  cleanInputUrl,
  detectPlatform,
  classifyExtractionError,
  getRetryDelayMs,
} = require('../src/services/api/urlUtils');

function runUrlReliabilityTests() {
  console.log('\n--- URL reliability / retry classification ---');

  // Share-sheet text, wrapping punctuation and tracking params
  assert.strictEqual(
    cleanInputUrl('Watch this reel https://www.instagram.com/reel/ABC123/?igsh=xyz on Instagram'),
    'https://www.instagram.com/reel/ABC123/'
  );
  assert.strictEqual(
    cleanInputUrl('(https://www.tiktok.com/@user/video/123?_r=1&_t=abc).'),
    'https://www.tiktok.com/@user/video/123'
  );
  assert.strictEqual(
    cleanInputUrl('www.youtube.com/watch?v=dQw4w9WgXcQ&si=tracking&utm_source=share'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.strictEqual(
    cleanInputUrl('https://youtu.be/dQw4w9WgXcQ?si=abc'),
    'https://youtu.be/dQw4w9WgXcQ'
  );

  // Hostname-based detection (no substring false positives)
  assert.strictEqual(detectPlatform('https://vm.tiktok.com/ZMxxxx/'), 'tiktok');
  assert.strictEqual(detectPlatform('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube');
  assert.strictEqual(detectPlatform('https://in.pinterest.com/pin/123/'), 'pinterest');
  assert.strictEqual(detectPlatform('https://pinterest.de/pin/123/'), 'pinterest');
  assert.strictEqual(detectPlatform('https://notinstagram.com/reel/ABC/'), 'unknown');
  assert.strictEqual(detectPlatform('https://example.com/?next=instagram.com/reel/ABC'), 'unknown');

  // Transient failures must retry, never become "private/not found"
  for (const message of [
    'AbortError: The operation was aborted',
    'Network request failed',
    'SnapSave service returned HTTP 503',
    'HTTP 429 Too Many Requests',
    'No download links found in SnapSave output.',
    'TikTok resolver did not respond.',
  ]) {
    const classified = classifyExtractionError(new Error(message));
    assert.strictEqual(classified.retryable, true, message);
    assert.notStrictEqual(classified.kind, 'private_or_unavailable', message);
  }

  // Only explicit evidence is private/unavailable and non-retryable
  const priv = classifyExtractionError(
    new Error('This YouTube video or song is unavailable, private, or has been removed.')
  );
  assert.strictEqual(priv.kind, 'private_or_unavailable');
  assert.strictEqual(priv.retryable, false);

  assert.strictEqual(classifyExtractionError(new Error('Unsupported link.')).retryable, false);
  assert.strictEqual(classifyExtractionError(new Error('Invalid YouTube URL.')).retryable, false);

  // Backoff grows and stays bounded
  assert.ok(getRetryDelayMs(0, 0) < getRetryDelayMs(1, 0));
  assert.ok(getRetryDelayMs(1, 0) < getRetryDelayMs(2, 0));
  assert.ok(getRetryDelayMs(9, 1) <= 3400);

  console.log('✅ URL normalization, platform detection and retry classification passed');
}

module.exports = { runUrlReliabilityTests };
