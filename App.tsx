import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Text,
  Pressable,
  Image,
  LogBox,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import { Header } from './src/components/Header';
import { PlatformPills } from './src/components/PlatformPills';
import { UrlInputBar } from './src/components/UrlInputBar';
import { MediaPreviewCard } from './src/components/MediaPreviewCard';
import { HistoryList } from './src/components/HistoryList';
import { HowToUseModal } from './src/components/HowToUseModal';
import { BottomNavBar, AppTab } from './src/components/BottomNavBar';
import { DownloadsScreen } from './src/components/DownloadsScreen';
import { AlertsScreen } from './src/components/AlertsScreen';
import { OpeningSplashScreen } from './src/components/OpeningSplashScreen';
import { UpdateModal } from './src/components/UpdateModal';
import { AdBannerSlot } from './src/components/AdBannerSlot';
import { RewardCenterScreen } from './src/components/RewardCenterScreen';
import { ensureDownloadCredit, initializeAdManager } from './src/services/ads/adManager';
import { SkeletonLines } from './src/components/ui';
import { ProUpgradeModal } from './src/components/ProUpgradeModal';
import { useProStore, syncLicenseWithBackend } from './src/store/useProStore';
import { COLORS, registerThemeStyles } from './src/theme/colors';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { MediaMetadata, PlatformType, QualityOption, DownloadHistoryItem } from './src/types';
import {
  extractMedia,
  InstagramRequiresBrowserError,
  cleanInputUrl,
  cleanInstagramMediaUrl,
} from './src/services/api/extractor';
import { shareDownloadedMedia } from './src/services/download/downloadManager';
import {
  enqueueDownload,
  subscribeDownloadCompleted,
  useDownloadQueue,
} from './src/services/download/downloadQueue';
import {
  requestNotificationPermissions,
  useNotifications,
} from './src/services/notifications/notificationService';
import {
  getDownloadHistory,
  deleteHistoryItem,
  clearAllHistory,
} from './src/services/storage/history';
import { getClipboardUrl } from './src/services/clipboard';
import {
  checkForAppUpdates,
  dismissUpdateVersion,
  UpdateCheckResult,
} from './src/services/update/updateChecker';
import { AppAlertProvider, showAppAlert } from './src/components/AppAlert';
import { checkAndFetchOtaUpdate, reloadForOtaUpdate } from './src/services/otaUpdates';
import { CURRENT_APP_VERSION } from './src/config/updateConfig';
import { Ionicons, FontAwesome5, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { UserProfileModal } from './src/components/UserProfileModal';

LogBox.ignoreLogs([
  'Due to changes in Androids permission requirements',
  'Due to changes in Android',
  "Can't open url:",
  "Can't open url: intent://",
  'SafeAreaView has been deprecated',
]);


const NativeInstagramBrowserModal =
  Platform.OS !== 'web'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- native-only lazy load keeps WebView out of web bundle
      (require('./src/components/InstagramBrowserModal').InstagramBrowserModal as React.ComponentType<any>)
    : null;
const NativeHeadlessInstagramExtractor =
  Platform.OS !== 'web'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- native-only lazy load keeps WebView out of web bundle
      (require('./src/components/HeadlessInstagramExtractor').HeadlessInstagramExtractor as React.ComponentType<any>)
    : null;

const RecentCardThumbnail: React.FC<{ item: DownloadHistoryItem }> = ({ item }) => {
  const [hasError, setHasError] = useState(false);

  if (item.thumbnail && !hasError) {
    return (
      <Image
        source={{ uri: item.thumbnail }}
        style={styles.recentThumb}
        onError={() => setHasError(true)}
      />
    );
  }

  return (
    <View style={[styles.recentThumb, styles.recentThumbPlaceholder]}>
      <Ionicons
        name={
          item.platform === 'youtube' || item.platform === 'youtube_music'
            ? 'logo-youtube'
            : item.platform === 'tiktok'
            ? 'videocam'
            : item.platform === 'pinterest'
            ? 'logo-pinterest'
            : item.platform === 'instagram'
            ? 'logo-instagram'
            : 'film'
        }
        size={22}
        color={COLORS.accentPrimary}
      />
    </View>
  );
};

let splashAlreadyShown = false;

function AppContent() {
  const insets = useSafeAreaInsets();
  const { isLight } = useTheme();
  const [showSplash, setShowSplash] = useState(!splashAlreadyShown);
  const [url, setUrl] = useState('');
  const [activeTab, setActiveTab] = useState<AppTab>('download');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformType | 'all'>('all');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeAttempt, setAnalyzeAttempt] = useState(1);
  const [currentMedia, setCurrentMedia] = useState<MediaMetadata | null>(null);
  const [historyItems, setHistoryItems] = useState<DownloadHistoryItem[]>([]);
  const [showHowToModal, setShowHowToModal] = useState(false);
  const [showInstagramBrowser, setShowInstagramBrowser] = useState(false);
  const [headlessInstagramUrl, setHeadlessInstagramUrl] = useState<string | null>(null);
  const [browserInitialUrl, setBrowserInitialUrl] = useState('https://www.instagram.com');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showProUpgradeModal, setShowProUpgradeModal] = useState(false);
  const [showUserProfileModal, setShowUserProfileModal] = useState(false);
  const [clipboardBanner, setClipboardBanner] = useState<{
    text: string;
    platform: string;
  } | null>(null);
  const lastHandledClipboardUrl = useRef<string>('');
  const fetchRequestIdRef = useRef(0);
  const urlRef = useRef('');
  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const queue = useDownloadQueue();
  const notificationState = useNotifications();
  const pro = useProStore();

  const loadHistory = async () => {
    const list = await getDownloadHistory();
    setHistoryItems(list);
  };

  const checkClipboard = async () => {
    const clip = await getClipboardUrl();
    if (
      clip &&
      clip.isValidMedia &&
      clip.text !== urlRef.current &&
      clip.text !== lastHandledClipboardUrl.current
    ) {
      setClipboardBanner({ text: clip.text, platform: clip.platform });
    }
  };

  const handleCheckForUpdates = async (isManual: boolean = false) => {
    // Small JS/UI OTA first (silent on failure); full-APK check below
    // still runs so native releases are never missed.
    const ota = await checkAndFetchOtaUpdate();
    if (ota.status === 'downloaded') {
      showAppAlert(
        'Update Ready',
        'A small update has been downloaded. Restart OmniSaver to apply it now, or it will apply next time you open the app.',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart Now', onPress: () => void reloadForOtaUpdate() },
        ]
      );
      return;
    }
    try {
      const res = await checkForAppUpdates(isManual);
      if (res.hasUpdate) {
        setUpdateInfo(res);
        setShowUpdateModal(true);
      } else if (isManual) {
        showAppAlert(
          'OmniSaver Up to Date',
          `You are using the latest version (v${CURRENT_APP_VERSION}) by Lakho's team.`
        );
      }
    } catch (err: any) {
      if (isManual) {
        showAppAlert('Update Check', err?.message || 'Could not connect to update service. Please verify your connection.');
      }
    }
  };


  // Load history & subscribe to completed background downloads on mount
  useEffect(() => {
    // Initial external-data synchronization on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadHistory();
    void checkClipboard();
    void initializeAdManager();

    const unsubCompleted = subscribeDownloadCompleted((savedItem) => {
      setHistoryItems((prev) => [
        savedItem,
        ...prev.filter((existing) => existing.id !== savedItem.id),
      ]);
    });

    // Auto-check for update after splash screen initializes
    const updateTimer = setTimeout(() => {
      void handleCheckForUpdates(false);
    }, 2000);

    // Sync PRO license & notifications whenever app returns to foreground
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncLicenseWithBackend();
        void checkClipboard();
      }
    });

    // License/notification sync is throttled inside the store; a slow
    // foreground pulse is enough and keeps network/battery use minimal.
    const liveSyncInterval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void syncLicenseWithBackend();
      }
    }, 5 * 60 * 1000);

    return () => {
      unsubCompleted();
      clearTimeout(updateTimer);
      appStateSub.remove();
      clearInterval(liveSyncInterval);
    };
  }, []);

  const handleApplyClipboard = () => {
    if (clipboardBanner) {
      const target = clipboardBanner.text;
      lastHandledClipboardUrl.current = target;
      setUrl(target);
      setClipboardBanner(null);
      handleFetchMedia(target);
    }
  };

  const handleDismissClipboard = () => {
    if (clipboardBanner) {
      lastHandledClipboardUrl.current = clipboardBanner.text;
      setClipboardBanner(null);
    }
  };

  const handleFetchMedia = async (targetUrlToFetch?: string) => {
    const raw = typeof targetUrlToFetch === 'string' ? targetUrlToFetch : url;
    const trimmed = cleanInputUrl(raw);
    if (!trimmed) {
      showAppAlert('Empty Link', 'Please paste a TikTok, Instagram, YouTube, or Pinterest link first.');
      return;
    }

    const requestId = fetchRequestIdRef.current + 1;
    fetchRequestIdRef.current = requestId;
    lastHandledClipboardUrl.current = trimmed;
    setClipboardBanner(null);
    setIsAnalyzing(true);
    setAnalyzeAttempt(1);
    setCurrentMedia(null);

    try {
      const media = await extractMedia(trimmed, {
        onRetry: (attempt) => {
          if (fetchRequestIdRef.current === requestId) setAnalyzeAttempt(attempt);
        },
      });
      if (fetchRequestIdRef.current !== requestId) return;
      setCurrentMedia(media);
    } catch (err: any) {
      if (fetchRequestIdRef.current !== requestId) return;
      if (err instanceof InstagramRequiresBrowserError || err.isInstagramLoginRequired) {
        setBrowserInitialUrl(trimmed);
        setShowInstagramBrowser(true);
      } else {
        showAppAlert(
          'Extraction Error',
          err.message || 'Unable to fetch video details. Please verify the link is active.'
        );
      }
    } finally {
      if (fetchRequestIdRef.current === requestId) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleHeadlessInstagramSuccess = (videoUrl: string, title?: string, poster?: string) => {
    setIsAnalyzing(false);
    setHeadlessInstagramUrl(null);
    handleCapturedInstagramVideo(videoUrl, title, poster);
  };

  const handleHeadlessInstagramError = (errorMsg: string) => {
    setIsAnalyzing(false);
    setHeadlessInstagramUrl(null);
    // Seamlessly transition to in-app browser without jarring error popups
    setShowInstagramBrowser(true);
  };

  const handleCapturedInstagramVideo = (videoUrl: string, title?: string, poster?: string) => {
    const cleanedUrl = cleanInstagramMediaUrl(videoUrl);
    const media: MediaMetadata = {
      id: String(Date.now()),
      platform: 'instagram',
      title: title || 'Instagram Video (No Login)',
      author: 'Instagram Creator',
      thumbnail: poster || '',
      videoUrl: cleanedUrl,
      originalUrl: browserInitialUrl || url,
      qualityOptions: [
        {
          label: 'HD Video (No Watermark)',
          url: cleanedUrl,
          type: 'video',
          quality: '1080p HD',
        },
      ],
    };

    setCurrentMedia(media);
  };

  const handleDownload = async (option: QualityOption) => {
    if (!currentMedia) return;

    // Free model: 3 downloads, then a rewarded ad unlocks 3 more.
    // Pro is unlimited and ad-free.
    const hasCredit = await ensureDownloadCredit(() => setShowProUpgradeModal(true));
    if (!hasCredit) return;

    try {
      if (notificationState.permissionStatus === 'undetermined') {
        void requestNotificationPermissions();
      }

      const isAudio = option.type === 'audio';
      const cleanTitle = (currentMedia.title || 'video')
        .slice(0, 30)
        .replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `${currentMedia.platform.toUpperCase()}_${cleanTitle}`;

      await enqueueDownload({
        url: option.url,
        filename,
        title: currentMedia.title || 'Untitled Video',
        author: currentMedia.author || 'Creator',
        platform: currentMedia.platform,
        thumbnail: currentMedia.thumbnail,
        originalUrl: currentMedia.originalUrl || url,
        qualityLabel: option.quality || (isAudio ? 'HD Song Audio' : 'HD'),
        isAudio,
        estimatedBytes: option.estimatedBytes,
        fileExtension: option.fileExtension,
      });

      setActiveTab('queue');
    } catch (err: any) {
      showAppAlert('Download Error', err.message || 'Failed to queue the download.');
    }
  };

  const handleDismissUpdate = async (version: string) => {
    await dismissUpdateVersion(version);
    setShowUpdateModal(false);
  };

  const handleShare = async (localUri: string) => {
    try {
      await shareDownloadedMedia(localUri);
    } catch (err: any) {
      showAppAlert('Share Error', err.message || 'Could not share the file.');
    }
  };

  const handleDeleteHistory = async (id: string) => {
    const updated = await deleteHistoryItem(id);
    setHistoryItems(updated);
  };

  const handleClearAllHistory = async () => {
    await clearAllHistory();
    setHistoryItems([]);
  };

  return (
    <View style={[styles.safeArea, { paddingTop: Math.max(insets.top, 8) }]}>
      <StatusBar style={isLight ? 'dark' : 'light'} />

      {/* Opening Splash Animation */}
      {showSplash && (
        <OpeningSplashScreen onAnimationFinish={() => { splashAlreadyShown = true; setShowSplash(false); }} />
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardContainer}
      >
        {/* Top Header App Bar */}
        <Header
          onOpenHowTo={() => setShowHowToModal(true)}
          activeDownloadsCount={queue.activeCount}
          onOpenDownloads={() => setActiveTab('queue')}
          hasUpdate={!!updateInfo?.hasUpdate}
          onOpenUpdate={() => handleCheckForUpdates(true)}
          isPro={pro.isPro}
          userName={pro.userName}
          onOpenProUpgrade={() => setShowProUpgradeModal(true)}
          onOpenProfile={() => setShowUserProfileModal(true)}
        />

        {/* Floating Clipboard Detection Toast */}
        {clipboardBanner && activeTab === 'download' && (
          <View style={styles.clipboardBanner}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Paste detected link and fetch media"
              style={styles.clipBannerTouch}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                handleApplyClipboard();
              }}
            >
              <View style={styles.clipLeft}>
                <View style={styles.clipIconCircle}>
                  <Ionicons name="link-outline" size={16} color={COLORS.accentPrimary} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.clipTagRow}>
                    <Text style={styles.clipTag}>{clipboardBanner.platform.toUpperCase()}</Text>
                    <Text style={styles.clipTitle}>Link Detected</Text>
                  </View>
                  <Text style={styles.clipSub} numberOfLines={1}>
                    {clipboardBanner.text}
                  </Text>
                </View>
              </View>
              <LinearGradient
                colors={COLORS.gradientPrimary}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.clipActionGradient}
              >
                <Ionicons name="arrow-down-circle-outline" size={14} color="#FFFFFF" style={{ marginRight: 5 }} />
                <Text style={styles.clipActionText}>Paste & Fetch</Text>
              </LinearGradient>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss detected link"
              style={styles.clipDismissBtn}
              onPress={handleDismissClipboard}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={16} color={COLORS.textMuted} />
            </Pressable>
          </View>
        )}

        {activeTab === 'download' ? (
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* User Account & VIP Subscription Status Strip */}
            <View style={styles.accountStatusStrip}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open profile"
                style={styles.accountStripLeft}
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowUserProfileModal(true);
                }}
              >
                <View style={[styles.avatarMiniWrap, pro.isPro && styles.avatarMiniWrapPro]}>
                  {pro.isPro ? (
                    <MaterialCommunityIcons name="crown" size={13} color={COLORS.gold} />
                  ) : (
                    <LinearGradient
                      colors={COLORS.gradientPrimary}
                      style={styles.avatarMiniGradient}
                    >
                      <Text style={styles.avatarMiniLetter}>{(pro.userName.charAt(0) || 'G').toUpperCase()}</Text>
                    </LinearGradient>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.accountNameRow}>
                    <Text style={styles.accountNameText} numberOfLines={1}>
                      {pro.userName}
                    </Text>
                    <Feather name="edit-2" size={11} color={COLORS.textMuted} />
                  </View>
                  <Text style={styles.accountSubText} numberOfLines={1}>
                    {pro.isPro ? pro.planMeta.title : 'Free Plan'}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.accountStripRight}>
                {pro.isPro ? (
                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync();
                      setShowUserProfileModal(true);
                    }}
                    style={[
                      styles.proTimePill,
                      pro.remainingTime.isGrace && styles.proTimePillGrace,
                    ]}
                  >
                    <Ionicons
                      name="timer-outline"
                      size={12}
                      color={pro.remainingTime.isGrace ? COLORS.gold : COLORS.success}
                    />
                    <Text
                      style={[
                        styles.proTimePillText,
                        pro.remainingTime.isGrace && { color: COLORS.gold },
                      ]}
                    >
                      {pro.remainingTime.shortLabel}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync();
                      setShowProUpgradeModal(true);
                    }}
                    style={styles.freeUpgradePill}
                  >
                    <Text style={styles.freeUpgradePillText}>Upgrade PRO ›</Text>
                  </Pressable>
                )}
              </View>
            </View>

            {/* Filter / Platform Selector Chips */}
            <PlatformPills
              selectedPlatform={selectedPlatform}
              onSelect={setSelectedPlatform}
            />

            {/* Live Active Download Progress Strip (when downloading in background) */}
            {queue.activeCount > 0 && (() => {
              const activeTask = queue.items.find((t) => t.status === 'downloading' || t.status === 'resolving');
              if (!activeTask) return null;
              const pct = Math.min(100, Math.max(0, Math.round(activeTask.telemetry?.percent || 0)));
              const speed = activeTask.telemetry?.speedText;
              return (
                <Pressable
                  style={styles.liveDownloadStrip}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setActiveTab('queue');
                  }}
                >
                  <View style={styles.liveDlTopRow}>
                    <View style={styles.liveDlLeft}>
                      <ActivityIndicator size="small" color={COLORS.accentPrimary} />
                      <Text style={styles.liveDlTitle} numberOfLines={1}>
                        {activeTask.title || 'Downloading media...'}
                      </Text>
                    </View>
                    <Text style={styles.liveDlPct}>
                      {pct}%{speed ? ` • ${speed}` : ''}
                    </Text>
                  </View>
                  <View style={styles.liveDlTrack}>
                    <View style={[styles.liveDlFill, { width: `${pct}%` }]} />
                  </View>
                </Pressable>
              );
            })()}

            {/* Unified Native Extractor Card */}
            <View
              style={[
                styles.extractorHeroCard,
                isLight && styles.extractorHeroCardLight,
              ]}
            >
              <View style={styles.extractorCardHeader}>
                <Text style={styles.extractorCardTitle}>Download Video or MP3</Text>
                <View style={styles.extractorBadgesRow}>
                  <View style={styles.miniQualityTag}>
                    <Text style={styles.miniQualityTagText}>4K UHD</Text>
                  </View>
                  <View style={styles.miniQualityTag}>
                    <Text style={styles.miniQualityTagText}>320k MP3</Text>
                  </View>
                </View>
              </View>

              <UrlInputBar
                url={url}
                onChangeUrl={(newUrl) => {
                  setUrl(newUrl);
                  if (!newUrl) {
                    fetchRequestIdRef.current += 1;
                    setIsAnalyzing(false);
                    setCurrentMedia(null);
                  }
                }}
                onSubmit={handleFetchMedia}
                isLoading={isAnalyzing}
              />
            </View>

            {/* Native 2-Column Quick Action Tiles */}
            {!currentMedia && (
              <View style={styles.capabilitiesContainer}>
                <View style={styles.capabilitiesRow}>
                  <Pressable
                    style={styles.capabilityBadge}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setBrowserInitialUrl(url.trim() || 'https://www.instagram.com');
                      setShowInstagramBrowser(true);
                    }}
                  >
                    <LinearGradient
                      colors={COLORS.instagramGradient}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.tileIconPill}
                    >
                      <FontAwesome5 name="instagram" size={15} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.capabilityText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>IG Browser</Text>
                      <Text style={styles.capabilitySub} numberOfLines={1}>
                        Private Reels
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    style={styles.capabilityBadge}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setActiveTab(queue.activeCount > 0 ? 'queue' : 'history');
                    }}
                  >
                    <View
                      style={[
                        styles.tileIconPill,
                        {
                          backgroundColor:
                            queue.activeCount > 0
                              ? 'rgba(34, 211, 238, 0.16)'
                              : 'rgba(52, 211, 153, 0.16)',
                        },
                      ]}
                    >
                      <Ionicons
                        name={queue.activeCount > 0 ? 'cloud-download' : 'folder-open'}
                        size={16}
                        color={queue.activeCount > 0 ? COLORS.accentPrimary : COLORS.success}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.capabilityText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                        {queue.activeCount > 0 ? 'Active Queue' : 'Saved Vault'}
                      </Text>
                      <Text style={styles.capabilitySub} numberOfLines={1}>
                        {queue.activeCount > 0
                          ? `${queue.activeCount} downloading`
                          : `${historyItems.length} ${historyItems.length === 1 ? 'file' : 'files'}`}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Real-time Analyzing / Loading Feedback Card */}
            {isAnalyzing && (
              <View style={styles.analyzingCard}>
                <LinearGradient
                  colors={COLORS.gradientPro}
                  style={styles.analyzingCardGradient}
                >
                  <View style={styles.analyzingSpinnerFrame}>
                    <ActivityIndicator size="small" color={COLORS.accentPrimary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.analyzingTitle}>
                      {url.includes('instagram.com') || url.includes('instagr.am')
                        ? 'Capturing Instagram Reel...'
                        : url.includes('tiktok.com')
                        ? 'Resolving TikTok (No Watermark)...'
                        : url.includes('pinterest.com') || url.includes('pin.it')
                        ? 'Fetching Pinterest Pin & Media...'
                        : 'Extracting 4K & Audio Streams...'}
                    </Text>
                    <Text style={styles.analyzingSub}>
                      {analyzeAttempt > 1
                        ? `Service was slow — retrying automatically (${analyzeAttempt}/3), no need to paste again…`
                        : 'Analyzing link & generating direct download links...'}
                    </Text>
                    <SkeletonLines testID="analyzing-skeleton" />
                  </View>
                </LinearGradient>
              </View>
            )}

            {/* Media Result & Download Card */}
            {currentMedia && (
              <MediaPreviewCard
                key={`${currentMedia.id || currentMedia.originalUrl}-${selectedPlatform}`}
                media={currentMedia}
                onDownload={handleDownload}
                activeQueueCount={queue.activeCount}
                onOpenDownloads={() => setActiveTab('queue')}
                defaultFormatTab={selectedPlatform === 'youtube_music' ? 'audio' : 'video'}
                onOpenProUpgrade={() => setShowProUpgradeModal(true)}
              />
            )}

            {/* Recent Downloads Horizontal Carousel */}
            {!currentMedia && historyItems.length > 0 && (
              <View style={styles.recentSection}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons name="time-outline" size={15} color={COLORS.accentPrimary} />
                    <Text style={styles.sectionTitle}>RECENTLY SAVED</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync();
                      setActiveTab('history');
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={styles.seeAllText}>View All ({historyItems.length}) ›</Text>
                  </Pressable>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.recentCarousel}
                >
                  {historyItems.slice(0, 6).map((item) => (
                    <Pressable
                      key={item.id}
                      style={styles.recentCard}
                      onPress={() => {
                        Haptics.selectionAsync();
                        handleShare(item.localUri);
                      }}
                    >
                      <RecentCardThumbnail item={item} />
                      <View style={styles.recentCardInfo}>
                        <View style={styles.recentPlatformBadge}>
                          <Text style={styles.recentPlatformText}>{item.platform.toUpperCase()}</Text>
                        </View>
                        <Text style={styles.recentTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                      </View>
                      <View style={styles.recentShareBtn}>
                        <Ionicons name="share-social-outline" size={13} color="#FFFFFF" />
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Ad / VIP Upgrade Placement Slot */}
            <AdBannerSlot
              placement="home"
              style={{ marginTop: 10 }}
              onPress={() => setShowProUpgradeModal(true)}
            />
          </ScrollView>
        ) : activeTab === 'queue' ? (
          <DownloadsScreen
            queue={queue}
            notificationPermission={notificationState.permissionStatus}
            onRequestNotifications={() => void requestNotificationPermissions()}
            onGoToHome={() => setActiveTab('download')}
            onOpenSaved={() => setActiveTab('history')}
          />
        ) : activeTab === 'rewards' ? (
          <RewardCenterScreen onOpenProUpgrade={() => setShowProUpgradeModal(true)} />
        ) : activeTab === 'alerts' ? (
          <AlertsScreen notificationState={notificationState} />
        ) : (
          <HistoryList
            items={historyItems}
            onShare={handleShare}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearAllHistory}
            onOpenProUpgrade={() => setShowProUpgradeModal(true)}
          />
        )}

        {/* Dedicated Professional Bottom Navigation Bar */}
        <BottomNavBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          activeDownloadsCount={queue.activeCount}
          pausedDownloadsCount={queue.pausedCount}
          historyCount={historyItems.length}
          unreadAlertsCount={notificationState.unreadCount}
          notificationsDenied={notificationState.permissionStatus === 'denied'}
        />

        {/* How To Use Modal */}
        <HowToUseModal
          visible={showHowToModal}
          onClose={() => setShowHowToModal(false)}
          onCheckUpdates={() => handleCheckForUpdates(true)}
        />

        {/* In-App Update Modal (Popup when update is available) */}
        <UpdateModal
          visible={showUpdateModal}
          updateInfo={updateInfo}
          onClose={() => setShowUpdateModal(false)}
          onDismissUpdate={handleDismissUpdate}
        />

        {/* In-App Instagram Downloader Browser Modal (Native Mobile Only) */}
        {NativeInstagramBrowserModal && (
          <NativeInstagramBrowserModal
            key={`${showInstagramBrowser}-${browserInitialUrl}`}
            visible={showInstagramBrowser}
            initialUrl={browserInitialUrl}
            onClose={() => setShowInstagramBrowser(false)}
            onVideoCaptured={handleCapturedInstagramVideo}
            onOpenProUpgrade={() => setShowProUpgradeModal(true)}
          />
        )}

        {/* User Profile & Subscription Management Modal */}
        <UserProfileModal
          visible={showUserProfileModal}
          onClose={() => setShowUserProfileModal(false)}
          onOpenUpgradeModal={() => setShowProUpgradeModal(true)}
        />

        {/* PRO Upgrade & License Activation Modal */}
        <ProUpgradeModal
          visible={showProUpgradeModal}
          onClose={() => setShowProUpgradeModal(false)}
        />

        {/* Background Headless Instagram Extractor (Native Mobile Only) */}
        {NativeHeadlessInstagramExtractor && (
          <NativeHeadlessInstagramExtractor
            key={headlessInstagramUrl || 'idle'}
            targetUrl={headlessInstagramUrl}
            onSuccess={handleHeadlessInstagramSuccess}
            onError={handleHeadlessInstagramError}
          />
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingBottom: 48,
  },
  clipboardBanner: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clipBannerTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clipDismissBtn: {
    padding: 6,
    marginLeft: 8,
    borderRadius: 8,
    backgroundColor: COLORS.cardBgLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  clipIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  clipTag: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    letterSpacing: 0.5,
  },
  clipTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  clipSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  clipActionGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginLeft: 8,
  },
  clipActionText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  analyzingCard: {
    marginHorizontal: 20,
    marginBottom: 18,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.35)',
  },
  analyzingCardGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 14,
  },
  analyzingSpinnerFrame: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.25)',
  },
  analyzingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  analyzingSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  instagramBrowserBanner: {
    marginHorizontal: 20,
    marginBottom: 18,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  instagramCardGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  igIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  igHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  igBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  igBadge: {
    backgroundColor: 'rgba(245, 133, 41, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  igBadgeText: {
    color: COLORS.warning,
    fontSize: 9,
    fontWeight: '800',
  },
  igBannerSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  igArrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.cardBgLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDownloadStrip: {
    marginHorizontal: 20,
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: COLORS.cardBgLight,
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.35)',
    gap: 8,
  },
  liveDlTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  liveDlLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveDlTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  liveDlPct: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    fontVariant: ['tabular-nums'],
  },
  liveDlTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.cardBgLight,
    overflow: 'hidden',
  },
  liveDlFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: COLORS.accentPrimary,
  },
  extractorHeroCard: {
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 16,
    paddingTop: 18,
    paddingBottom: 2,
    borderRadius: 24,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  extractorHeroCardLight: {
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  extractorCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  extractorCardTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  extractorBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  miniQualityTag: {
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.25)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniQualityTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.accentPrimary,
    letterSpacing: 0.3,
  },
  capabilitiesContainer: {
    marginHorizontal: 20,
    marginBottom: 18,
    gap: 8,
  },
  capabilitiesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  capabilityBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    minHeight: 76,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 18,
    gap: 8,
  },
  tileIconPill: {
    width: 36,
    height: 36,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capabilityText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
  },
  capabilitySub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  recentSection: {
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.8,
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.accentPrimary,
  },
  recentCarousel: {
    paddingLeft: 20,
    paddingRight: 28,
    gap: 12,
  },
  recentCard: {
    width: 170,
    backgroundColor: COLORS.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    overflow: 'hidden',
  },
  recentThumb: {
    width: '100%',
    height: 96,
    backgroundColor: COLORS.surface,
  },
  recentThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentCardInfo: {
    padding: 10,
  },
  recentPlatformBadge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.cardBgLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginBottom: 4,
  },
  recentPlatformText: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: '800',
  },
  recentTitle: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  recentShareBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformShowcase: {
    paddingHorizontal: 20,
    gap: 10,
  },
  showcaseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  showcaseIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showcaseTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  showcaseSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  accountStatusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 10,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 64,
  },
  accountStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  avatarMiniWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: COLORS.cardBgLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMiniWrapPro: {
    backgroundColor: 'rgba(251, 191, 36, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
  },
  avatarMiniGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMiniLetter: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  accountNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  accountNameText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  accountSubText: {
    fontSize: 11.5,
    lineHeight: 15,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  accountStripRight: {
    alignItems: 'flex-end',
  },
  proTimePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  proTimePillGrace: {
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  proTimePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.success,
    fontVariant: ['tabular-nums'],
  },
  freeUpgradePill: {
    backgroundColor: 'rgba(232, 200, 122, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(232, 200, 122, 0.25)',
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  freeUpgradePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accentPrimary,
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});


export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppAlertProvider>
          <AppContent />
        </AppAlertProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
