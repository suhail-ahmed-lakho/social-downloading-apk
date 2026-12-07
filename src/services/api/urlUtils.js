// Pure URL + extraction-error helpers shared by the app and unit tests.
// Keep this file dependency-free so tests can require it directly.

const SUPPORTED_HOST_SUFFIXES = [
  { platform: 'tiktok', suffixes: ['tiktok.com'] },
  { platform: 'instagram', suffixes: ['instagram.com', 'instagr.am', 'ddinstagram.com'] },
  { platform: 'youtube', suffixes: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'] },
  { platform: 'pinterest', suffixes: ['pinterest.com', 'pinterest.co.uk', 'pinterest.ca', 'pinterest.com.au', 'pin.it', 'pinimg.com'] },
];

function hostnameOf(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function platformForHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  for (const entry of SUPPORTED_HOST_SUFFIXES) {
    for (const suffix of entry.suffixes) {
      if (host === suffix || host.endsWith(`.${suffix}`)) return entry.platform;
    }
  }
  // Regional Pinterest domains: pinterest.de, pinterest.fr, in.pinterest.com, etc.
  if (/(^|\.)pinterest\.[a-z]{2,}(\.[a-z]{2})?$/.test(host)) return 'pinterest';
  return 'unknown';
}

function stripTrailingPunctuation(value) {
  let out = value.trim();
  // Share-sheet text often wraps links: (https://...), "https://...", link.
  out = out.replace(/^[<("']+/, '');
  let changed = true;
  while (changed && out.length > 0) {
    changed = false;
    const last = out[out.length - 1];
    if ('.,;:!?'.includes(last)) {
      out = out.slice(0, -1);
      changed = true;
    } else if (last === ')' && (out.match(/\(/g) || []).length < (out.match(/\)/g) || []).length) {
      out = out.slice(0, -1);
      changed = true;
    } else if (last === ']' && (out.match(/\[/g) || []).length < (out.match(/\]/g) || []).length) {
      out = out.slice(0, -1);
      changed = true;
    } else if (last === '}' && (out.match(/\{/g) || []).length < (out.match(/\}/g) || []).length) {
      out = out.slice(0, -1);
      changed = true;
    } else if ('>"\''.includes(last)) {
      out = out.slice(0, -1);
      changed = true;
    }
  }
  return out;
}

function extractCandidateUrls(input) {
  if (!input) return [];
  const text = String(input);
  const candidates = [];
  const explicit = text.match(/https?:\/\/(?:(?!https?:\/\/)[^\s"'<>])+/gi) || [];
  for (const match of explicit) candidates.push(stripTrailingPunctuation(match));

  if (candidates.length === 0) {
    // Bare links pasted without a scheme, e.g. www.instagram.com/reel/XYZ
    const bare = text.match(
      /(?:www\.|m\.|vm\.|vt\.|music\.)?(?:tiktok\.com|instagram\.com|instagr\.am|youtube\.com|youtu\.be|pinterest\.[a-z.]+|pin\.it)\/[^\s"'<>]*/gi
    ) || [];
    for (const match of bare) {
      candidates.push(`https://${stripTrailingPunctuation(match)}`);
    }
  }
  return candidates.filter(Boolean);
}

const TRACKING_PARAMS = new Set([
  'igsh', 'igshid', 'fbclid', 'gclid', 'si', 'feature', 'ref', 'ref_src',
  'share_id', 'sender_device', 'is_from_webapp', '_r', '_t', 'u_code',
]);

function normalizeMediaUrl(input) {
  const candidates = extractCandidateUrls(input);
  if (candidates.length === 0) return String(input || '').trim();

  // Prefer the first supported-platform link when share text contains several.
  const chosen = candidates.find((c) => platformForHostname(hostnameOf(c)) !== 'unknown') || candidates[0];

  try {
    const url = new URL(chosen);
    url.hostname = url.hostname.toLowerCase();
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        url.searchParams.delete(key);
      }
    }
    const platform = platformForHostname(url.hostname);
    if (platform === 'instagram' || platform === 'tiktok' || platform === 'pinterest') {
      // Path carries the media id for these platforms; query strings are
      // share/tracking noise that can make upstream extractors flaky.
      url.search = '';
    }
    return url.toString();
  } catch {
    return stripTrailingPunctuation(chosen);
  }
}

function cleanInputUrl(input) {
  return normalizeMediaUrl(input);
}

function detectPlatform(url) {
  const normalized = normalizeMediaUrl(url);
  return platformForHostname(hostnameOf(normalized));
}

/**
 * Classify an extraction failure. Only explicit evidence (private /
 * unavailable / removed wording from the platform itself) may be reported
 * to the user as private or not found. Network, timeout, rate-limit and
 * upstream-extractor failures are transient and must be auto-retried.
 */
function classifyExtractionError(error) {
  const message = String((error && error.message) || error || '');
  const lower = message.toLowerCase();

  if (error && error.isInstagramLoginRequired) {
    return { kind: 'browser_required', retryable: false, message };
  }
  if (/invalid (youtube|instagram|tiktok|pinterest)? ?url|please enter|empty link/.test(lower)) {
    return { kind: 'invalid', retryable: false, message };
  }
  if (/unsupported link/.test(lower)) {
    return { kind: 'unsupported', retryable: false, message };
  }
  if (
    /private account|video is private|this video is unavailable|unavailable, private|has been removed|account is private/.test(lower)
  ) {
    return { kind: 'private_or_unavailable', retryable: false, message };
  }
  if (
    /abort|timeout|timed out|network|fetch failed|failed to fetch|econn|enotfound|socket|429|rate.?limit|too many requests|http 5\d\d|returned http|service unavailable|bad gateway|gateway timeout/.test(lower)
  ) {
    return { kind: 'transient', retryable: true, message };
  }
  // Unknown extractor failures (third-party resolver hiccups, unexpected
  // payloads, empty result sets) are treated as transient: retrying the
  // same link a moment later very often succeeds, and the user must never
  // be told "private/not found" without evidence.
  return { kind: 'unknown', retryable: true, message };
}

function getRetryDelayMs(attempt, randomValue) {
  const base = [650, 1500, 3000][Math.min(attempt, 2)] || 3000;
  const jitter = Math.floor((typeof randomValue === 'number' ? randomValue : Math.random()) * 350);
  return base + jitter;
}

module.exports = {
  cleanInputUrl,
  normalizeMediaUrl,
  extractCandidateUrls,
  detectPlatform,
  platformForHostname,
  classifyExtractionError,
  getRetryDelayMs,
};
