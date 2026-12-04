import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Text,
  TouchableOpacity,
  Image,
  LogBox,
  ActivityIndicator,
  StatusBar as RNStatusBar,
  AppState,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

LogBox.ignoreLogs([
  'Due to changes in Androids permission requirements',
  'Due to changes in Android',
  "Can't open url:",
  "Can't open url: intent://",
  'SafeAreaView has been deprecated',
]);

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
import { ProUpgradeModal } from './src/components/ProUpgradeModal';
import { useProStore, syncLicenseWithBackend } from './src/store/useProStore';
import { COLORS } from './src/theme/colors';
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
import { CURRENT_APP_VERSION } from './src/config/updateConfig';
import { Ionicons, FontAwesome5, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { UserProfileModal } from './src/components/UserProfileModal';

const NativeInstagramBrowserModal =
  Platform.OS !== 'web'
    ? (require('./src/components/InstagramBrowserModal').InstagramBrowserModal as React.ComponentType<any>)
    : null;
const NativeHeadlessInstagramExtractor =
  Platform.OS !== 'web'
    ? (require('./src/components/HeadlessInstagramExtractor').HeadlessInstagramExtractor as React.ComponentType<any>)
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

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [url, setUrl] = useState('');
  const [activeTab, setActiveTab] = useState<AppTab>('download');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformType | 'all'>('all');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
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

  const queue = useDownloadQueue();
  const notificationState = useNotifications();
  const pro = useProStore();

  // Load history & subscribe to completed background downloads on mount
  useEffect(() => {
    void loadHistory();
    void checkClipboard();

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

    // Live 25s pulse sync while app is open in foreground
    const liveSyncInterval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void syncLicenseWithBackend();
      }
    }, 25000);

    return () => {
      unsubCompleted();
      clearTimeout(updateTimer);
      appStateSub.remove();
      clearInterval(liveSyncInterval);
    };
  }, []);

  const loadHistory = async () => {
    const list = await getDownloadHistory();
    setHistoryItems(list);
  };

  const checkClipboard = async () => {
    const clip = await getClipboardUrl();
    if (
      clip &&
      clip.isValidMedia &&
      clip.text !== url &&
      clip.text !== lastHandledClipboardUrl.current
    ) {
      setClipboardBanner({ text: clip.text, platform: clip.platform });
    }
  };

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
      Alert.alert('Empty Link', 'Please paste a TikTok, Instagram, YouTube, or Pinterest link first.');
      return;
    }

    lastHandledClipboardUrl.current = trimmed;
    setClipboardBanner(null);
    setIsAnalyzing(true);
    setCurrentMedia(null);

    try {
      const media = await extractMedia(trimmed);
      setCurrentMedia(media);
    } catch (err: any) {
      if (err instanceof InstagramRequiresBrowserError || err.isInstagramLoginRequired) {
        setBrowserInitialUrl(trimmed);
        setShowInstagramBrowser(true);
      } else {
        Alert.alert(
          'Extraction Error',
          err.message || 'Unable to fetch video details. Please verify the link is active.'
        );
      }
    } finally {
      setIsAnalyzing(false);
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
      Alert.alert('Download Error', err.message || 'Failed to queue the download.');
    }
  };

  const handleCheckForUpdates = async (isManual: boolean = false) => {
    try {
      const res = await checkForAppUpdates(isManual);
      if (res.hasUpdate) {
        setUpdateInfo(res);
        setShowUpdateModal(true);
      } else if (isManual) {
        Alert.alert(
          'OmniSaver Up to Date',
          `You are using the latest version (v${CURRENT_APP_VERSION}) by Lakho's team.`
        );
      }
    } catch (err: any) {
      if (isManual) {
        Alert.alert('Update Check', err?.message || 'Could not connect to update service. Please verify your connection.');
      }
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
      Alert.alert('Share Error', err.message || 'Could not share the file.');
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
    <View style={styles.safeArea}>
      <StatusBar style="light" />

      {/* Opening Splash Animation */}
      {showSplash && (
        <OpeningSplashScreen onAnimationFinish={() => setShowSplash(false)} />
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
            <TouchableOpacity
              style={styles.clipBannerTouch}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                handleApplyClipboard();
              }}
              activeOpacity={0.88}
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
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.clipDismissBtn}
              onPress={handleDismissClipboard}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={16} color={COLORS.textMuted} />
            </TouchableOpacity>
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
              <TouchableOpacity
                style={styles.accountStripLeft}
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowUserProfileModal(true);
                }}
                activeOpacity={0.82}
              >
                <View style={[styles.avatarMiniWrap, pro.isPro && styles.avatarMiniWrapPro]}>
                  {pro.isPro ? (
                    <MaterialCommunityIcons name="crown" size={13} color="#FBBF24" />
                  ) : (
                    <LinearGradient
                      colors={['#3B82F6', '#1D4ED8']}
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
                    {pro.isPro ? pro.planMeta.title : `Free Plan • ${pro.guestId}`}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.accountStripRight}>
                {pro.isPro ? (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setShowUserProfileModal(true);
                    }}
                    style={[
                      styles.proTimePill,
                      pro.remainingTime.isGrace && styles.proTimePillGrace,
                    ]}
                    activeOpacity={0.82}
                  >
                    <Ionicons
                      name="timer-outline"
                      size={12}
                      color={pro.remainingTime.isGrace ? '#F59E0B' : '#10B981'}
                    />
                    <Text
                      style={[
                        styles.proTimePillText,
                        pro.remainingTime.isGrace && { color: '#FBBF24' },
                      ]}
                    >
                      {pro.remainingTime.shortLabel}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setShowProUpgradeModal(true);
                    }}
                    style={styles.freeUpgradePill}
                    activeOpacity={0.82}
                  >
                    <Text style={styles.freeUpgradePillText}>Upgrade PRO ›</Text>
                  </TouchableOpacity>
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
                <TouchableOpacity
                  style={styles.liveDownloadStrip}
                  activeOpacity={0.85}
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
                </TouchableOpacity>
              );
            })()}

            {/* Unified Native Extractor Card */}
            <View style={styles.extractorHeroCard}>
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
                  <TouchableOpacity
                    style={styles.capabilityBadge}
                    activeOpacity={0.82}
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
                      <Text style={styles.capabilityText}>IG Browser</Text>
                      <Text style={styles.capabilitySub} numberOfLines={1}>
                        Private Reels
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.capabilityBadge}
                    activeOpacity={0.82}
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
                              ? 'rgba(255, 94, 58, 0.16)'
                              : 'rgba(16, 185, 129, 0.16)',
                        },
                      ]}
                    >
                      <Ionicons
                        name={queue.activeCount > 0 ? 'cloud-download' : 'folder-open'}
                        size={16}
                        color={queue.activeCount > 0 ? COLORS.accentPrimary : '#10B981'}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.capabilityText}>
                        {queue.activeCount > 0 ? 'Active Queue' : 'Saved Vault'}
                      </Text>
                      <Text style={styles.capabilitySub} numberOfLines={1}>
                        {queue.activeCount > 0
                          ? `${queue.activeCount} downloading`
                          : `${historyItems.length} ${historyItems.length === 1 ? 'file' : 'files'}`}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Real-time Analyzing / Loading Feedback Card */}
            {isAnalyzing && (
              <View style={styles.analyzingCard}>
                <LinearGradient
                  colors={['#171B28', '#0F121C']}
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
                      Analyzing link & generating direct download links...
                    </Text>
                  </View>
                </LinearGradient>
              </View>
            )}

            {/* Media Result & Download Card */}
            {currentMedia && (
              <MediaPreviewCard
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
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setActiveTab('history');
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Text style={styles.seeAllText}>View All ({historyItems.length}) ›</Text>
                  </TouchableOpacity>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.recentCarousel}
                >
                  {historyItems.slice(0, 6).map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={styles.recentCard}
                      activeOpacity={0.82}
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
                        <Ionicons name="share-social-outline" size={13} color={COLORS.textPrimary} />
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Ad / VIP Upgrade Placement Slot */}
            <AdBannerSlot
              placement="home"
              style={{ paddingHorizontal: 20, marginTop: 10 }}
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
        ) : activeTab === 'alerts' ? (
          <AlertsScreen notificationState={notificationState} />
        ) : (
          <HistoryList
            items={historyItems}
            onShare={handleShare}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearAllHistory}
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
            targetUrl={headlessInstagramUrl}
            onSuccess={handleHeadlessInstagramSuccess}
            onError={handleHeadlessInstagramError}
          />
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingTop: Platform.OS === 'android' ? ((RNStatusBar.currentHeight || 24) + 6) : 48,
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 48,
  },
  clipboardBanner: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: '#121624',
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: 14,
    padding: 12,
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
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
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
    borderColor: 'rgba(255, 94, 58, 0.35)',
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
    backgroundColor: 'rgba(255, 94, 58, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 94, 58, 0.25)',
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
    borderColor: 'rgba(255, 255, 255, 0.08)',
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
    color: '#F58529',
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
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDownloadStrip: {
    marginHorizontal: 20,
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: '#161A29',
    borderWidth: 1,
    borderColor: 'rgba(255, 94, 58, 0.35)',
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  liveDlFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: COLORS.accentPrimary,
  },
  extractorHeroCard: {
    marginHorizontal: 20,
    marginBottom: 14,
    paddingTop: 14,
    paddingBottom: 2,
    borderRadius: 22,
    backgroundColor: '#151926',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  extractorCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  extractorCardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  extractorBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  miniQualityTag: {
    backgroundColor: 'rgba(255, 94, 58, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 94, 58, 0.25)',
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
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    gap: 10,
  },
  tileIconPill: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capabilityText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  capabilitySub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 1,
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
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
    borderRadius: 14,
    padding: 12,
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
    backgroundColor: '#0E131F',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  accountStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  avatarMiniWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMiniWrapPro: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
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
    fontSize: 13,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: -0.2,
  },
  accountSubText: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
  accountStripRight: {
    alignItems: 'flex-end',
  },
  proTimePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  proTimePillGrace: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  proTimePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#34D399',
    fontVariant: ['tabular-nums'],
  },
  freeUpgradePill: {
    backgroundColor: 'rgba(255, 107, 0, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 0, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  freeUpgradePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.accentPrimary,
  },
});
