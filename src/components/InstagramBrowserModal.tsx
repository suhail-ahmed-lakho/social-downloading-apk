import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import { Ionicons, Feather, FontAwesome5 } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING, registerThemeStyles } from '../theme/colors';
import { cleanInstagramMediaUrl, extractInstagramViaSnapSave } from '../services/api/extractor';
import { useProStore } from '../store/useProStore';
import { requestRewardedUnlock } from '../services/ads/adManager';
import { showAppAlert } from './AppAlert';

interface InstagramBrowserModalProps {
  visible: boolean;
  initialUrl: string;
  onClose: () => void;
  onVideoCaptured: (videoUrl: string, title?: string, poster?: string) => void;
  onOpenProUpgrade?: () => void;
}

const MOBILE_CHROME_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

export const InstagramBrowserModal: React.FC<InstagramBrowserModalProps> = ({
  visible,
  initialUrl,
  onClose,
  onVideoCaptured,
  onOpenProUpgrade,
}) => {
  const pro = useProStore();
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<any>(null);
  const quickFetchTimeoutRef = useRef<any>(null);
  const deliveredRef = useRef(false);
  const sessionRef = useRef(0);

  const [capturedVideoUrl, setCapturedVideoUrl] = useState<string | null>(null);
  const [capturedPoster, setCapturedPoster] = useState<string | null>(null);
  const [isLoadingPage, setIsLoadingPage] = useState(true);
  const [currentBrowserUrl, setCurrentBrowserUrl] = useState<string>(
    initialUrl.trim().startsWith('http') ? initialUrl.trim() : 'https://www.instagram.com'
  );
  const [isQuickFetching, setIsQuickFetching] = useState(false);
  const [statusPrompt, setStatusPrompt] = useState('Download This Reel (Instant)');
  const [needsLogin, setNeedsLogin] = useState(false);

  const attemptDeliverMedia = async (url: string, title?: string, poster?: string) => {
    if (deliveredRef.current) return;
    deliveredRef.current = true;
    const captureCheck = await pro.recordCapture();
    if (!captureCheck.allowed) {
      showAppAlert(
        'Daily Free Limit Reached',
        'Free users can capture 3 private videos per day in the in-app browser.\n\nWatch a short ad for an extra capture, or upgrade to OmniSaver PRO for unlimited private captures!',
        [
          {
            text: 'Watch Ad for +1 Capture',
            onPress: async () => {
              await requestRewardedUnlock('batch_download');
              onVideoCaptured(url, title || 'Instagram Media', poster);
              onClose();
            },
          },
          {
            text: 'Upgrade to PRO (Rs. 150/mo)',
            onPress: () => {
              onClose();
              if (onOpenProUpgrade) onOpenProUpgrade();
            },
          },
          { text: 'Cancel', style: 'cancel', onPress: () => { deliveredRef.current = false; } },
        ]
      );
      return;
    }

    onVideoCaptured(url, title || 'Instagram Media', poster);
    onClose();
  };

  // Reset per-open state during render when the session key changes
  // (React-recommended alternative to setState-in-effect).
  const sessionKey = `${visible ? 'open' : 'closed'}:${initialUrl}`;
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);
  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    if (visible) {
      setCapturedVideoUrl(null);
      setCapturedPoster(null);
      setIsQuickFetching(false);
      setStatusPrompt('Download This Reel (Instant)');
      setNeedsLogin(false);
      setIsLoadingPage(true);
      setCurrentBrowserUrl(
        initialUrl.trim().startsWith('http') ? initialUrl.trim() : 'https://www.instagram.com'
      );
    }
  }

  useEffect(() => {
    sessionRef.current += 1;
    deliveredRef.current = false;
  }, [sessionKey]);

  useEffect(() => {
    if (!visible && quickFetchTimeoutRef.current) {
      clearTimeout(quickFetchTimeoutRef.current);
      quickFetchTimeoutRef.current = null;
    }
  }, [visible]);

  useEffect(() => {
    return () => {
      if (quickFetchTimeoutRef.current) {
        clearTimeout(quickFetchTimeoutRef.current);
      }
    };
  }, []);

  const injectedBeforeContent = `
    (function() {
      window.__captured_url = null;
      function cleanUrl(raw) {
        if (!raw) return '';
        var u = raw;
        u = u.replace(/\\\\\\//g, '/').replace(/\\\\\//g, '/').replace(/\\\//g, '/');
        u = u.replace(/\\\\u0026/g, '&').replace(/\\u0026/g, '&');
        u = u.replace(/&amp;/g, '&');
        u = u.replace(/["'\\\\]+$/, '');
        return u;
      }

      function report(url, poster, type) {
        if (!url) return;
        var finalUrl = cleanUrl(url);
        if (!finalUrl || window.__captured_url === finalUrl) return;
        if (finalUrl.indexOf('blob:') === 0 || finalUrl.indexOf('http') !== 0) return;
        window.__captured_url = finalUrl;
        try {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: type || 'VIDEO_FOUND',
            url: finalUrl,
            poster: poster || ''
          }));
        } catch(e) {}
      }

      // 1. Intercept fetch for both video and high-res image requests
      var origFetch = window.fetch;
      if (origFetch) {
        window.fetch = async function(input, init) {
          try {
            var reqUrl = (typeof input === 'string') ? input : (input && input.url ? input.url : '');
            if (reqUrl && (reqUrl.indexOf('cdninstagram.com') !== -1 || reqUrl.indexOf('fbcdn.net') !== -1 || reqUrl.indexOf('instagram') !== -1)) {
              if (reqUrl.indexOf('.mp4') !== -1) {
                report(reqUrl, '', 'VIDEO_FOUND');
              }
            }
          } catch(e) {}

          var res = await origFetch.apply(this, arguments);
          try {
            var ct = res.headers && res.headers.get ? res.headers.get('content-type') : '';
            if (ct && (ct.indexOf('json') !== -1 || ct.indexOf('text') !== -1)) {
              var clone = res.clone();
              var text = await clone.text();
              var matches = text.match(/https?:[\\\\/]+[^"'\\s<>]+\.mp4[^"'\\s<>"]*/g);
              if (matches && matches.length > 0) {
                for (var m = 0; m < matches.length; m++) {
                  var candidate = cleanUrl(matches[m]);
                  if (candidate && candidate.indexOf('http') === 0 && candidate.indexOf('blob:') === -1) {
                    report(candidate, '', 'VIDEO_FOUND');
                    break;
                  }
                }
              }
            }
          } catch(e) {}
          return res;
        };
      }

      // 2. Intercept XMLHttpRequest
      var origOpen = XMLHttpRequest.prototype.open;
      var origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function(method, url) {
        try {
          if (url && typeof url === 'string' && (url.indexOf('cdninstagram.com') !== -1 || url.indexOf('fbcdn.net') !== -1 || url.indexOf('instagram') !== -1)) {
            if (url.indexOf('.mp4') !== -1) {
              report(url, '', 'VIDEO_FOUND');
            }
          }
        } catch(e) {}
        return origOpen.apply(this, arguments);
      };

      XMLHttpRequest.prototype.send = function() {
        this.addEventListener('load', function() {
          try {
            if (this.responseType === '' || this.responseType === 'text') {
              var text = this.responseText;
              if (text && text.indexOf('.mp4') !== -1) {
                var matches = text.match(/https?:[\\\\/]+[^"'\\s<>]+\.mp4[^"'\\s<>"]*/g);
                if (matches && matches.length > 0) {
                  for (var m = 0; m < matches.length; m++) {
                    var candidate = cleanUrl(matches[m]);
                    if (candidate && candidate.indexOf('http') === 0 && candidate.indexOf('blob:') === -1) {
                      report(candidate, '', 'VIDEO_FOUND');
                      break;
                    }
                  }
                }
              }
            }
          } catch(e) {}
        });
        return origSend.apply(this, arguments);
      };
    })();
    true;
  `;

  // Injected JavaScript that detects HTML5 video playback, images, and auto-dismisses login prompts
  const injectedJS = `
    (function() {
      function cleanUrl(raw) {
        if (!raw) return '';
        var u = raw;
        u = u.replace(/\\\\\\//g, '/').replace(/\\\\\//g, '/').replace(/\\\//g, '/');
        u = u.replace(/\\\\u0026/g, '&').replace(/\\u0026/g, '&');
        u = u.replace(/&amp;/g, '&');
        u = u.replace(/["'\\\\]+$/, '');
        return u;
      }

      function report(url, poster, type) {
        if (!url) return;
        var finalUrl = cleanUrl(url);
        if (!finalUrl) return;
        try {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: type || 'VIDEO_FOUND',
            url: finalUrl,
            poster: poster || ''
          }));
        } catch(e) {}
      }

      function cleanPageChrome() {
        try {
          // Hide Instagram cookie/terms/app-open banners that overlap the
          // bottom navigation and our download bar. Only banner-like fixed
          // elements are touched; login forms and media stay untouched.
          var nodes = document.querySelectorAll('div, section, aside');
          for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var text = (el.innerText || '').trim();
            if (!text || text.length > 220) continue;
            var isTerms = text.indexOf('By continuing, you agree') !== -1;
            var isCookie = text.indexOf('cookies') !== -1 && text.indexOf('Allow') !== -1;
            if (isTerms || isCookie) {
              var pos = window.getComputedStyle(el).position;
              if (pos === 'fixed' || pos === 'sticky' || el.getBoundingClientRect().height < 140) {
                el.style.display = 'none';
              }
            }
          }
          // Report login wall so the app can show clear guidance.
          var bodyText = document.body ? (document.body.innerText || '') : '';
          var hasLoginForm = !!document.querySelector('input[name="username"], input[type="password"]');
          var loginSplash = bodyText.indexOf('Log in or sign up') !== -1 && !document.querySelector('video');
          if (hasLoginForm || loginSplash) {
            try {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'LOGIN_REQUIRED' }));
            } catch(e) {}
          }
        } catch(e) {}
      }

      function scanForMedia() {
        cleanPageChrome();
        // 1. Performance Resource Timing API
        try {
          if (window.performance && typeof window.performance.getEntriesByType === 'function') {
            var entries = window.performance.getEntriesByType('resource');
            for (var p = entries.length - 1; p >= 0; p--) {
              var entryName = entries[p].name;
              if (entryName && entryName.indexOf('.mp4') !== -1 && (entryName.indexOf('cdninstagram.com') !== -1 || entryName.indexOf('fbcdn.net') !== -1 || entryName.indexOf('instagram') !== -1)) {
                report(entryName, '', 'VIDEO_FOUND');
                return;
              }
            }
          }
        } catch(e) {}

        // 2. Meta og:video
        var meta = document.querySelector('meta[property="og:video"]') ||
                   document.querySelector('meta[property="og:video:secure_url"]');
        if (meta && meta.content && meta.content.indexOf('http') === 0) {
          report(meta.content, '', 'VIDEO_FOUND');
          return;
        }

        // 3. HTML5 <video> elements
        var videos = document.querySelectorAll('video');
        for (var i = 0; i < videos.length; i++) {
          var v = videos[i];
          var src = v.currentSrc || v.src;
          if (!src && v.querySelector('source')) {
            src = v.querySelector('source').src;
          }
          if (src && src.indexOf('http') === 0 && src.indexOf('blob:') === -1) {
            report(src, v.poster || '', 'VIDEO_FOUND');
            return;
          }
        }

        // 4. Scan HTML & Script tags for mp4 strings
        var docHtml = document.documentElement ? document.documentElement.innerHTML : '';
        if (docHtml && docHtml.indexOf('.mp4') !== -1) {
          var htmlMatches = docHtml.match(/https?:[\\/]+[^"'\\s<>]+\.mp4[^"'\\s<>"]*/g);
          if (htmlMatches && htmlMatches.length > 0) {
            for (var h = 0; h < htmlMatches.length; h++) {
              var candidate = cleanUrl(htmlMatches[h]);
              if (candidate && candidate.indexOf('http') === 0 && candidate.indexOf('blob:') === -1) {
                report(candidate, '', 'VIDEO_FOUND');
                return;
              }
            }
          }
        }

        // 5. If no video found, scan for main post image (photo posts)
        var postImgs = document.querySelectorAll('article img[src*="cdninstagram"], [role="presentation"] img[src*="cdninstagram"], img[src*="fbcdn"]');
        for (var pi = 0; pi < postImgs.length; pi++) {
          var imgUrl = postImgs[pi].src || postImgs[pi].currentSrc;
          if (imgUrl && imgUrl.indexOf('http') === 0 && imgUrl.indexOf('blob:') === -1 && postImgs[pi].naturalWidth > 300) {
            report(imgUrl, imgUrl, 'IMAGE_FOUND');
            return;
          }
        }

        // 6. Force play HTML5 videos
        for (var vi = 0; vi < videos.length; vi++) {
          try {
            videos[vi].muted = true;
            videos[vi].setAttribute('playsinline', '');
            videos[vi].play().catch(function(){});
          } catch(e) {}
        }

        // 7. Auto-click only explicit play controls (never generic buttons,
        // which could trigger follow/like/login actions).
        var clickables = document.querySelectorAll('[aria-label="Play"], [aria-label="play"]');
        for (var j = 0; j < clickables.length; j++) {
          try { clickables[j].click(); } catch(e) {}
        }
      }

      document.addEventListener('play', scanForMedia, true);
      document.addEventListener('playing', scanForMedia, true);
      document.addEventListener('loadeddata', scanForMedia, true);
      setInterval(scanForMedia, 900);
      scanForMedia();
    })();
    true;
  `;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'LOGIN_REQUIRED') {
        setNeedsLogin(true);
        return;
      }
      if ((data.type === 'VIDEO_FOUND' || data.type === 'IMAGE_FOUND') && data.url) {
        const cleaned = cleanInstagramMediaUrl(data.url);
        if (cleaned && cleaned.startsWith('http')) {
          if (quickFetchTimeoutRef.current) {
            clearTimeout(quickFetchTimeoutRef.current);
            quickFetchTimeoutRef.current = null;
          }
          if (deliveredRef.current) return;
          setNeedsLogin(false);
          setCapturedVideoUrl((prev) => prev || cleaned);
          if (data.poster) setCapturedPoster(data.poster);
          const session = sessionRef.current;
          setTimeout(() => {
            if (sessionRef.current === session) {
              void attemptDeliverMedia(cleaned, 'Instagram Media', data.poster || undefined);
            }
          }, 350);
        }
      }
    } catch {
      // Ignore non-json messages
    }
  };

  const handleDownload = () => {
    if (capturedVideoUrl) {
      if (quickFetchTimeoutRef.current) {
        clearTimeout(quickFetchTimeoutRef.current);
        quickFetchTimeoutRef.current = null;
      }
      void attemptDeliverMedia(capturedVideoUrl, 'Instagram Media', capturedPoster || undefined);
    }
  };

  const handleQuickDownload = async () => {
    const target = currentBrowserUrl || initialUrl;
    setIsQuickFetching(true);
    setStatusPrompt('Resolving Video...');

    if (quickFetchTimeoutRef.current) {
      clearTimeout(quickFetchTimeoutRef.current);
    }
    // 15-second fallback timeout to prevent infinite hang
    quickFetchTimeoutRef.current = setTimeout(() => {
      setIsQuickFetching(false);
      setStatusPrompt('Tap Play on Video to Capture');
    }, 15000);

    try {
      const snapPromise = extractInstagramViaSnapSave(target);
      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 10000)
      );
      const media = await Promise.race([snapPromise, timeoutPromise]);
      if (media && media.videoUrl) {
        if (quickFetchTimeoutRef.current) {
          clearTimeout(quickFetchTimeoutRef.current);
          quickFetchTimeoutRef.current = null;
        }
        setIsQuickFetching(false);
        void attemptDeliverMedia(media.videoUrl, media.title, media.thumbnail);
        return;
      }
    } catch (err: any) {
      console.warn('Quick extract in browser failed:', err?.message);
    }

    // Reset cleanly if resolution did not yield within quick timeout
    if (quickFetchTimeoutRef.current) {
      clearTimeout(quickFetchTimeoutRef.current);
      quickFetchTimeoutRef.current = null;
    }
    setIsQuickFetching(false);
    setStatusPrompt('Tap Play on Video to Capture');
  };

  const cleanUrl = initialUrl.trim().startsWith('http')
    ? initialUrl.trim()
    : 'https://www.instagram.com';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.safeArea,
          { paddingTop: Math.max(insets.top, Platform.OS === 'android' ? 8 : 0) },
        ]}
      >
        {/* Browser Top Navigation Bar */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Close Instagram browser">
            <Ionicons name="close" size={24} color={COLORS.textPrimary} />
          </Pressable>

          <View style={styles.titleColumn}>
            <View style={styles.titleRow}>
              <LinearGradient
                colors={COLORS.instagramGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.brandChip}
              >
                <FontAwesome5 name="instagram" size={13} color="#FFFFFF" />
              </LinearGradient>
              <Text style={styles.titleText}>Instagram Downloader</Text>
              <View style={[styles.limitBadge, pro.isPro && styles.limitBadgePro]}>
                <Text style={[styles.limitBadgeText, pro.isPro && styles.limitBadgeTextPro]}>
                  {pro.isPro ? 'PRO UNLIMITED' : `${Math.max(0, 3 - pro.dailyFreePrivateCaptures)}/3 FREE`}
                </Text>
              </View>
            </View>
            <Text style={styles.subText} numberOfLines={1}>
              {pro.isPro ? 'Pro • Unlimited in-app captures' : 'Free users get 3 private captures per day, then a rewarded ad'}
            </Text>
          </View>

          <Pressable
            onPress={() => webViewRef.current?.reload()}
            style={styles.iconBtn}
          >
            <Feather name="refresh-cw" size={18} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        {/* Loading Indicator */}
        {isLoadingPage && (
          <View style={styles.pageLoader}>
            <View style={styles.loaderTrack}>
              <View style={styles.loaderFill} />
            </View>
            <Text style={styles.loaderText}>Loading Instagram…</Text>
          </View>
        )}

        {/* Embedded WebView */}
        <View style={styles.webViewContainer}>
          {React.createElement(WebView as any, {
            ref: webViewRef,
            source: { uri: cleanUrl },
            injectedJavaScriptBeforeContentLoaded: injectedBeforeContent,
            injectedJavaScript: injectedJS,
            onMessage: handleMessage,
            onNavigationStateChange: (navState: any) => {
              if (navState && navState.url && navState.url.startsWith('http')) {
                setCurrentBrowserUrl(navState.url);
              }
            },
            onLoadStart: () => setIsLoadingPage(true),
            onLoadEnd: () => setIsLoadingPage(false),
            onShouldStartLoadWithRequest: (request: any) => {
              const reqUrl = request.url.toLowerCase();
              // Prevent redirecting away to native Instagram app
              if (
                reqUrl.startsWith('intent://') ||
                reqUrl.startsWith('instagram://') ||
                reqUrl.startsWith('market://')
              ) {
                return false;
              }
              return true;
            },
            allowsInlineMediaPlayback: true,
            mediaPlaybackRequiresUserAction: false,
            javaScriptEnabled: true,
            domStorageEnabled: true,
            sharedCookiesEnabled: true,
            thirdPartyCookiesEnabled: true,
            userAgent: MOBILE_CHROME_USER_AGENT,
            style: styles.webView,
          })}
        </View>

        {/* Floating Capture Overlay Bar */}
        {capturedVideoUrl ? (
          <View style={[styles.captureBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.captureInfo}>
              <Ionicons name="checkmark-circle" size={22} color={COLORS.accentPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.captureTitle}>Media Detected!</Text>
                <Text style={styles.captureSubtitle}>
                  Ready to download in HD to your Gallery
                </Text>
              </View>
            </View>

            <Pressable
              style={styles.downloadCaptureBtn}
              onPress={handleDownload}
            >
              <Ionicons name="arrow-down-circle" size={17} color="#FFFFFF" />
              <Text style={styles.downloadCaptureText}>Download HD</Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={[styles.bottomBarContainer, { paddingBottom: Math.max(insets.bottom, 12) }]}
          >
            {needsLogin ? (
              <View style={styles.loginGuide} testID="instagram-login-guide">
                <Ionicons name="lock-closed-outline" size={16} color={COLORS.warning} />
                <Text style={styles.loginGuideText}>
                  Instagram is asking to log in. Log in above to capture private media, or tap
                  Instant Download for public reels.
                </Text>
              </View>
            ) : null}
            <Pressable
              style={[
                styles.quickExtractBtn,
                statusPrompt === 'Tap Play on Video to Capture' && styles.quickExtractBtnHint,
              ]}
              onPress={handleQuickDownload}
              disabled={isQuickFetching || isLoadingPage}
              accessibilityRole="button"
              accessibilityLabel={needsLogin ? 'Try instant download' : statusPrompt}
              accessibilityState={{ disabled: isQuickFetching || isLoadingPage }}
            >
              {isQuickFetching ? (
                <View style={styles.btnRow}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.quickExtractText}>Resolving Video...</Text>
                </View>
              ) : (
                <View style={styles.btnRow}>
                  <Ionicons
                    name={statusPrompt.includes('Play') ? 'play-circle' : 'flash'}
                    size={16}
                    color="#FFFFFF"
                  />
                  <Text style={styles.quickExtractText}>
                    {isLoadingPage
                      ? 'Loading Instagram…'
                      : needsLogin && statusPrompt === 'Download This Reel (Instant)'
                        ? 'Try Instant Download'
                        : statusPrompt}
                  </Text>
                </View>
              )}
            </Pressable>
            <View style={styles.hintBar}>
              <Ionicons name="information-circle-outline" size={16} color={COLORS.textMuted} />
              <Text style={styles.hintText}>
                {statusPrompt === 'Tap Play on Video to Capture'
                  ? 'Video is loading. Tap on the video to start playback.'
                  : 'Or play the video once for in-browser capture.'}
              </Text>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const createStyles = () => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  brandChip: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleColumn: {
    flex: 1,
    paddingHorizontal: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  limitBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  limitBadgePro: {
    backgroundColor: 'rgba(34, 211, 238, 0.15)',
    borderColor: 'rgba(34, 211, 238, 0.4)',
  },
  limitBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.textMuted,
  },
  limitBadgeTextPro: {
    color: COLORS.accentPrimary,
  },
  subText: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  pageLoader: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
    gap: 6,
  },
  loaderTrack: {
    height: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardBgLight,
    overflow: 'hidden',
  },
  loaderFill: {
    height: '100%',
    width: '45%',
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentPrimary,
  },
  loaderText: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  webView: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  captureBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
    gap: 12,
  },
  captureInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  captureTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  captureSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  downloadCaptureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accentDark,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  downloadCaptureText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  bottomBarContainer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardBorder,
    gap: SPACING.sm,
  },
  loginGuide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warning,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  loginGuideText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  quickExtractBtn: {
    backgroundColor: COLORS.accentDark,
    borderRadius: RADIUS.md,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  quickExtractBtnHint: {
    borderColor: COLORS.accentBorder,
    backgroundColor: COLORS.accentDark,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickExtractText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  hintBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  hintText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
