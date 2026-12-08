import React, { useState } from 'react';
import {
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  Pressable,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, TOUCH_TARGET, registerThemeStyles } from '../theme/colors';
import { EmptyState, ScreenHeader } from './ui';
import {
  checkRemoteAnnouncements,
  clearNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NotificationItem,
  NotificationState,
  openNotificationSettings,
  requestNotificationPermissions,
  sendTestNotification,
} from '../services/notifications/notificationService';
import { syncLicenseWithBackend, getProState } from '../store/useProStore';

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface AlertsScreenProps {
  notificationState: NotificationState;
}

export const AlertsScreen: React.FC<AlertsScreenProps> = ({ notificationState }) => {
  const [showPushSetup, setShowPushSetup] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Haptics.selectionAsync();
      const devId = getProState().deviceId;
      await Promise.allSettled([
        syncLicenseWithBackend(),
        checkRemoteAnnouncements(devId),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCopyToken = async () => {
    const value = notificationState.expoPushToken || notificationState.projectId || '';
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {}
  };

  const renderStatusCard = () => {
    const status = notificationState.permissionStatus;

    if (status === 'granted') {
      return (
        <View style={[styles.statusCard, styles.statusCardGranted]} testID="alerts-status-granted">
          <View style={styles.statusHeader}>
            <View style={[styles.statusIconWrap, { backgroundColor: COLORS.successSoft }]}>
              <Ionicons name="notifications" size={18} color={COLORS.success} />
            </View>
            <View style={styles.statusCopy}>
              <Text style={styles.statusTitle}>Notifications Active</Text>
              <Text style={styles.statusSubtitle}>
                Download completion, background progress, and app updates are enabled.
              </Text>
            </View>
          </View>
          {__DEV__ && (
            <View style={styles.statusActionsRow}>
              <Pressable
                testID="alerts-test-btn"
                accessibilityRole="button"
                accessibilityLabel="Send test alert"
                style={styles.testBtn}
                onPress={() => void sendTestNotification()}
              >
                <Ionicons name="paper-plane" size={13} color={COLORS.textPrimary} />
                <Text style={styles.testBtnText}>Send Test Alert</Text>
              </Pressable>
              <Pressable
                testID="alerts-push-info-btn"
                accessibilityRole="button"
                accessibilityLabel="Toggle push setup details"
                style={styles.pushSetupToggle}
                onPress={() => setShowPushSetup((prev) => !prev)}
              >
                <Ionicons name="key-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.pushSetupToggleText}>
                  {showPushSetup ? 'Hide Push Setup' : 'Broadcast Setup'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      );
    }

    if (status === 'denied') {
      return (
        <View style={[styles.statusCard, styles.statusCardDenied]} testID="alerts-status-denied">
          <View style={styles.statusHeader}>
            <View style={[styles.statusIconWrap, { backgroundColor: 'rgba(251, 191, 36, 0.16)' }]}>
              <Ionicons name="notifications-off" size={18} color={COLORS.warning} />
            </View>
            <View style={styles.statusCopy}>
              <Text style={styles.statusTitle}>Notifications Denied in Settings</Text>
              <Text style={styles.statusSubtitle}>
                Downloads still save in the background and appear below. Open Settings anytime to turn
                status-bar alerts back on.
              </Text>
            </View>
          </View>
          <View style={styles.statusActionsRow}>
            <Pressable
              testID="alerts-open-settings-btn"
                accessibilityRole="button"
                accessibilityLabel="Open app notification settings"
              style={styles.enableBtn}
              onPress={() => void openNotificationSettings()}
            >
              <Ionicons name="settings-outline" size={14} color="#FFFFFF" />
              <Text style={styles.enableBtnText}>Open App Settings</Text>
            </Pressable>
            {__DEV__ && (
              <>
                <Pressable
                  testID="alerts-test-btn"
                accessibilityRole="button"
                accessibilityLabel="Send test alert"
                  style={styles.testBtn}
                  onPress={() => void sendTestNotification()}
                >
                  <Text style={styles.testBtnText}>Add In-App Alert</Text>
                </Pressable>
                <Pressable
                  testID="alerts-push-info-btn"
                accessibilityRole="button"
                accessibilityLabel="Toggle push setup details"
                  style={styles.pushSetupToggle}
                  onPress={() => setShowPushSetup((prev) => !prev)}
                >
                  <Text style={styles.pushSetupToggleText}>
                    {showPushSetup ? 'Hide Setup' : 'Push Setup'}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      );
    }

    return (
      <View style={styles.statusCard} testID="alerts-status-undetermined">
        <View style={styles.statusHeader}>
          <View style={[styles.statusIconWrap, { backgroundColor: COLORS.accentSoft }]}>
            <Ionicons name="notifications-outline" size={18} color={COLORS.accentPrimary} />
          </View>
          <View style={styles.statusCopy}>
            <Text style={styles.statusTitle}>Stay Updated on Downloads</Text>
            <Text style={styles.statusSubtitle}>
              Get instant status-bar alerts when background videos finish or new platform fixes release.
            </Text>
          </View>
        </View>
        <View style={styles.statusActionsRow}>
          <Pressable
            testID="alerts-enable-btn"
                accessibilityRole="button"
                accessibilityLabel="Allow notifications"
            style={styles.enableBtn}
            onPress={() => void requestNotificationPermissions()}
          >
            <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" />
            <Text style={styles.enableBtnText}>Allow Notifications</Text>
          </Pressable>
          {__DEV__ && (
            <Pressable
              testID="alerts-push-info-btn"
                accessibilityRole="button"
                accessibilityLabel="Toggle push setup details"
              style={styles.pushSetupToggle}
              onPress={() => setShowPushSetup((prev) => !prev)}
            >
              <Text style={styles.pushSetupToggleText}>
                {showPushSetup ? 'Hide Setup' : 'Push Setup'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  const renderFeedItem = ({ item }: { item: NotificationItem }) => {
    const isDownload = item.category === 'download';
    const isAnnouncement = item.category === 'announcement';
    const iconName = isDownload
      ? 'checkmark-circle'
      : isAnnouncement
        ? 'megaphone'
        : 'shield-checkmark';
    const iconColor = isDownload
      ? COLORS.success
      : isAnnouncement
        ? COLORS.accentPrimary
        : COLORS.info;
    const iconBg = isDownload
      ? 'rgba(52, 211, 153, 0.14)'
      : isAnnouncement
        ? 'rgba(34, 211, 238, 0.14)'
        : 'rgba(56, 189, 248, 0.14)';
    const categoryLabel = isDownload ? 'DOWNLOAD' : isAnnouncement ? 'UPDATE' : 'VIP / SYSTEM';

    return (
      <View style={[styles.feedItem, !item.read && styles.feedItemUnread]}>
        <Pressable
          testID={`alert-item-${item.id}`}
          style={styles.feedPressable}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}. ${item.read ? 'Read' : 'Unread'}`}
          onPress={() => markNotificationRead(item.id)}
        >
        <View style={[styles.feedIconBox, { backgroundColor: iconBg }]}>
          <Ionicons name={iconName} size={19} color={iconColor} />
        </View>
        <View style={styles.feedBodyCol}>
          <View style={styles.feedTitleRow}>
            <Text style={styles.feedTitle} numberOfLines={2}>
              {item.title}
            </Text>
            {!item.read ? <View style={styles.unreadDot} /> : null}
          </View>
          <Text style={styles.feedBody}>{item.body}</Text>
          <View style={styles.feedFooter}>
            <View style={styles.feedMetaLeft}>
              <View style={[styles.catBadge, { backgroundColor: iconBg }]}>
                <Text style={[styles.catBadgeText, { color: iconColor }]}>{categoryLabel}</Text>
              </View>
              <Text style={styles.feedTime}>{formatRelativeTime(item.createdAt)}</Text>
            </View>
          </View>
        </View>
        </Pressable>
        {item.ctaUrl ? (
          <Pressable
            style={styles.ctaButton}
            accessibilityRole="button"
            accessibilityLabel={`Open link for ${item.title}`}
            onPress={() => void Linking.openURL(item.ctaUrl!)}
          >
            <Text style={styles.ctaLink}>Open ›</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container} testID="screen-alerts">
      <View style={styles.topSection}>
        <ScreenHeader
          title="Alerts"
          subtitle={
            notificationState.unreadCount > 0
              ? `${notificationState.unreadCount} unread updates`
              : 'VIP updates & download alerts'
          }
          right={
            <View style={styles.headerActions}>
              <Pressable
                testID="alerts-sync-btn"
                accessibilityRole="button"
                accessibilityLabel="Refresh alerts"
                style={styles.smallGhostBtn}
                onPress={() => void handleRefresh()}
                disabled={isRefreshing}
              >
                <Ionicons
                  name={isRefreshing ? 'sync' : 'refresh-outline'}
                  size={17}
                  color={COLORS.accentPrimary}
                />
              </Pressable>
              {notificationState.items.length > 0 ? (
                <>
                  <Pressable
                    testID="alerts-mark-read-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Mark all alerts as read"
                    style={styles.smallGhostBtn}
                    onPress={markAllNotificationsRead}
                  >
                    <Text style={styles.smallGhostText}>Read All</Text>
                  </Pressable>
                  <Pressable
                    testID="alerts-clear-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Clear all alerts"
                    style={styles.smallGhostBtn}
                    onPress={clearNotifications}
                  >
                    <Text style={styles.smallGhostText}>Clear</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          }
        />

        {renderStatusCard()}

        {__DEV__ && showPushSetup ? (
          <View style={styles.pushInfoBox} testID="alerts-push-setup-panel">
            <Text style={styles.pushInfoTitle}>Push & Remote Broadcast Readiness</Text>
            <Text style={styles.pushInfoText}>
              1. In-app & remote alerts sync automatically from looknow.cyou/api/notifications even if a
              user denies OS notifications.{'\n'}
              2. For true lock-screen push broadcasts (FCM + Expo Push API), link Firebase FCM credentials
              in EAS and send to registered ExpoPushTokens.
            </Text>
            <View style={styles.tokenBox}>
              <Text style={styles.tokenLabel} numberOfLines={1}>
                {notificationState.expoPushToken
                  ? `Token: ${notificationState.expoPushToken}`
                  : `EAS Project: ${notificationState.projectId || 'Not set'}`}
              </Text>
              <Pressable style={styles.copyTokenBtn} onPress={() => void handleCopyToken()}>
                <Text style={styles.copyTokenText}>{copiedToken ? 'Copied' : 'Copy'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      {notificationState.items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            testID="alerts-empty-state"
            icon="notifications-outline"
            title="You’re All Caught Up"
            message="Notifications from completed downloads and OmniSaver announcements will appear here."
          />
        </View>
      ) : (
        <FlatList
          data={notificationState.items}
          keyExtractor={(item) => item.id}
          renderItem={renderFeedItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={COLORS.accentPrimary}
              colors={[COLORS.accentPrimary]}
            />
          }
        />
      )}
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  topSection: {
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    gap: SPACING.md,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallGhostBtn: {
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorderLight,
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  smallGhostText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusCard: {
    backgroundColor: COLORS.cardBg,
    marginHorizontal: SPACING.xl,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: SPACING.lg,
    gap: SPACING.md,
    ...SHADOWS.card,
  },
  statusCardGranted: {
    borderColor: 'rgba(52, 211, 153, 0.3)',
  },
  statusCardDenied: {
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  statusHeader: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  statusIconWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCopy: {
    flex: 1,
  },
  statusTitle: {
    color: COLORS.textPrimary,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '800',
    marginBottom: 3,
  },
  statusSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  statusActionsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  enableBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accentPrimary,
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  enableBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  testBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.cardBgLight,
    borderWidth: 1,
    borderColor: COLORS.cardBorderLight,
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  testBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  pushSetupToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  pushSetupToggleText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  pushInfoBox: {
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.xl,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: SPACING.md,
    gap: 8,
  },
  pushInfoTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  pushInfoText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    lineHeight: 17,
  },
  tokenBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.cardBg,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  tokenLabel: {
    flex: 1,
    color: COLORS.textMuted,
    fontSize: 11,
  },
  copyTokenBtn: {
    backgroundColor: COLORS.accentSoft,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  copyTokenText: {
    color: COLORS.accentPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  feedItem: {
    backgroundColor: COLORS.cardBg,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: SPACING.lg,
    ...SHADOWS.card,
  },
  feedItemUnread: {
    borderColor: COLORS.accentBorder,
    backgroundColor: COLORS.cardBgLight,
  },
  feedIconBox: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  feedMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  feedBodyCol: {
    flex: 1,
    gap: 4,
  },
  feedTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  feedTitle: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14.5,
    lineHeight: 19,
    fontWeight: '800',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.accentPrimary,
  },
  feedBody: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  feedFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  feedTime: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  ctaLink: {
    color: COLORS.accentPrimary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  feedPressable: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  ctaButton: {
    alignSelf: 'flex-end',
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});
