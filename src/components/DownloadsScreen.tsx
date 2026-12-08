import React from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  Pressable,
  View,
} from 'react-native';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING, TOUCH_TARGET, TYPE, registerThemeStyles } from '../theme/colors';
import { AnimatedProgress, EmptyState, SuccessPop } from './ui';
import {
  cancelDownload,
  clearCompletedDownloads,
  DownloadQueueItem,
  DownloadQueueSnapshot,
  pauseDownload,
  removeQueueItem,
  resumeDownload,
  retryDownload,
} from '../services/download/downloadQueue';
import { formatSpeed } from '../services/download/downloadTelemetry';
import { shareDownloadedMedia } from '../services/download/downloadManager';
import { NotificationPermissionState } from '../services/notifications/notificationService';
import { showAppAlert } from './AppAlert';

interface DownloadsScreenProps {
  queue: DownloadQueueSnapshot;
  notificationPermission: NotificationPermissionState;
  onRequestNotifications: () => void;
  onGoToHome: () => void;
  onOpenSaved: () => void;
}

export const DownloadsScreen: React.FC<DownloadsScreenProps> = ({
  queue,
  notificationPermission,
  onRequestNotifications,
  onGoToHome,
  onOpenSaved,
}) => {
  const hasFinishedItems = queue.items.some(
    (item) =>
      item.status === 'completed' || item.status === 'failed' || item.status === 'cancelled'
  );

  const handleShare = async (item: DownloadQueueItem) => {
    if (!item.localUri) return;
    try {
      await shareDownloadedMedia(item.localUri);
    } catch (err: unknown) {
      showAppAlert('Share Error', err instanceof Error ? err.message : 'Unable to share file.');
    }
  };

  const renderPlatformBadge = (item: DownloadQueueItem) => {
    switch (item.platform) {
      case 'tiktok':
        return <FontAwesome5 name="tiktok" size={11} color={COLORS.tiktok} />;
      case 'instagram':
        return <FontAwesome5 name="instagram" size={11} color="#E1306C" />;
      case 'youtube':
      case 'youtube_music':
        return <FontAwesome5 name="youtube" size={11} color="#FF0000" />;
      case 'pinterest':
        return <FontAwesome5 name="pinterest" size={11} color={COLORS.pinterest || '#E60023'} />;
      default:
        return <Ionicons name="videocam" size={12} color={COLORS.textSecondary} />;
    }
  };

  const getStatusMeta = (status: DownloadQueueItem['status']) => {
    switch (status) {
      case 'downloading':
        return { label: 'Downloading', color: COLORS.accentPrimary, bg: COLORS.accentSoft };
      case 'resolving':
        return { label: 'Preparing', color: COLORS.info, bg: 'rgba(56, 189, 248, 0.14)' };
      case 'queued':
        return { label: 'Queued', color: COLORS.textMuted, bg: 'rgba(148, 163, 184, 0.14)' };
      case 'paused':
        return { label: 'Paused', color: COLORS.warning, bg: 'rgba(251, 191, 36, 0.15)' };
      case 'completed':
        return { label: 'Completed', color: COLORS.success, bg: COLORS.successSoft };
      case 'failed':
        return { label: 'Failed', color: COLORS.danger, bg: COLORS.dangerSoft };
      case 'cancelled':
        return { label: 'Cancelled', color: COLORS.textMuted, bg: 'rgba(100, 116, 139, 0.14)' };
    }
  };

  const renderItem = ({ item }: { item: DownloadQueueItem }) => {
    const statusMeta = getStatusMeta(item.status);
    const { telemetry } = item;
    const isActiveTransfer =
      item.status === 'downloading' || item.status === 'resolving' || item.status === 'queued';

    return (
      <View style={styles.card} testID={`download-item-${item.id}`}>
        <View style={styles.cardHeader}>
          {item.thumbnail ? (
            <Image source={{ uri: item.thumbnail }} style={styles.thumb} resizeMode="cover" />
          ) : (
            <View style={styles.thumbFallback}>
              <Ionicons
                name={item.isAudio ? 'musical-notes' : 'film'}
                size={20}
                color={COLORS.accentPrimary}
              />
            </View>
          )}

          <View style={styles.titleBlock}>
            <View style={styles.metaTopRow}>
              <View style={styles.platformChip}>
                {renderPlatformBadge(item)}
                <Text style={styles.platformChipText}>{item.qualityLabel}</Text>
              </View>

              <View
                testID={`download-status-${item.id}`}
                style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}
              >
                {item.status === 'completed' ? (
                  <SuccessPop>
                    <Ionicons name="checkmark-circle" size={13} color={COLORS.success} />
                  </SuccessPop>
                ) : null}
                <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
                  {statusMeta.label}
                </Text>
              </View>
            </View>

            <Text style={styles.itemTitle} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
        </View>

        {/* Progress Bar */}
        <View style={styles.progressSection}>
          <View style={styles.progressTrack}>
            <AnimatedProgress
              percent={
                telemetry.totalBytes <= 0 && isActiveTransfer && telemetry.downloadedBytes > 0
                  ? Math.max(15, Math.min(82, Math.round(Math.log10(1 + telemetry.downloadedBytes / 1048576) * 35)))
                  : Math.max(item.status === 'queued' ? 4 : 2, telemetry.percent)
              }
              colors={
                item.status === 'completed'
                  ? ['#34D399', '#059669']
                  : item.status === 'paused'
                    ? ['#FBBF24', '#B45309']
                    : item.status === 'failed'
                      ? ['#FB7185', '#B91C1C']
                      : COLORS.gradientPrimary
              }
            />
          </View>
        </View>

        {/* 4-Cell Live Telemetry Matrix: % | Speed | Downloaded | Remaining */}
        <View style={styles.telemetryGrid}>
          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>PROGRESS</Text>
            <Text style={styles.telemetryValueAccent} testID="telemetry-percent">
              {telemetry.totalBytes <= 0 && isActiveTransfer && telemetry.downloadedBytes > 0
                ? 'Live'
                : `${telemetry.isEstimated ? '~' : ''}${telemetry.percent}%`}
            </Text>
          </View>

          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>SPEED</Text>
            <Text style={styles.telemetryValue} testID="telemetry-speed">
              {item.status === 'downloading' ? telemetry.speedText : item.status === 'paused' ? 'Paused' : '0 KB/s'}
            </Text>
          </View>

          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>DOWNLOADED</Text>
            <Text style={styles.telemetryValue} testID="telemetry-downloaded">
              {telemetry.downloadedMB}
            </Text>
          </View>

          <View style={styles.telemetryCell}>
            <Text style={styles.telemetryLabel}>REMAINING</Text>
            <Text style={styles.telemetryValue} testID="telemetry-remaining">
              {telemetry.totalBytes > 0
                ? `${telemetry.isEstimated ? '~' : ''}${telemetry.remainingMB} left`
                : isActiveTransfer && telemetry.downloadedBytes > 0
                  ? 'Streaming'
                  : telemetry.etaText}
            </Text>
          </View>
        </View>

        {/* Total / ETA sub-strip */}
        <View style={styles.subTelemetryRow}>
          <Text style={styles.subTelemetryText} numberOfLines={1}>
            {telemetry.statusText || 'Ready'}
            {telemetry.totalBytes > 0
              ? ` • ${telemetry.isEstimated ? 'Est. Total ~' : 'Total '}${telemetry.totalMB}`
              : ''}
          </Text>
          {isActiveTransfer && telemetry.etaText !== '--' ? (
            <Text style={styles.etaBadge} testID="telemetry-eta">
              {telemetry.isEstimated ? `~${telemetry.etaText}` : telemetry.etaText}
            </Text>
          ) : null}
        </View>

        {item.errorMessage ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={14} color={COLORS.danger} />
            <Text style={styles.errorText}>{item.errorMessage}</Text>
          </View>
        ) : null}

        {/* Action Controls */}
        <View style={styles.actionsRow}>
          {isActiveTransfer ? (
            <>
              <Pressable
                testID="btn-pause-download"
                accessibilityRole="button"
                accessibilityLabel="Pause download"
                style={styles.secondaryActionBtn}
                onPress={() => void pauseDownload(item.id)}
              >
                <Ionicons name="pause" size={14} color={COLORS.textPrimary} />
                <Text style={styles.secondaryActionText}>Pause</Text>
              </Pressable>
              <Pressable
                testID="btn-cancel-download"
                accessibilityRole="button"
                accessibilityLabel="Cancel download"
                style={styles.dangerActionBtn}
                onPress={() => void cancelDownload(item.id)}
              >
                <Ionicons name="close" size={15} color={COLORS.danger} />
                <Text style={styles.dangerActionText}>Cancel</Text>
              </Pressable>
            </>
          ) : item.status === 'paused' ? (
            <>
              <Pressable
                testID="btn-resume-download"
                accessibilityRole="button"
                accessibilityLabel="Resume download"
                style={styles.primaryActionBtn}
                onPress={() => void resumeDownload(item.id)}
              >
                <Ionicons name="play" size={14} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Resume</Text>
              </Pressable>
              <Pressable
                testID="btn-cancel-download"
                accessibilityRole="button"
                accessibilityLabel="Cancel download"
                style={styles.dangerActionBtn}
                onPress={() => void cancelDownload(item.id)}
              >
                <Ionicons name="close" size={15} color={COLORS.danger} />
                <Text style={styles.dangerActionText}>Cancel</Text>
              </Pressable>
            </>
          ) : item.status === 'completed' ? (
            <>
              <Pressable
                testID="btn-share-download"
                accessibilityRole="button"
                accessibilityLabel="Share or open downloaded file"
                style={styles.successActionBtn}
                onPress={() => void handleShare(item)}
              >
                <Ionicons name="share-social" size={14} color={COLORS.success} />
                <Text style={styles.successActionText}>Share / Open</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryActionBtn}
                onPress={onOpenSaved}
              >
                <Ionicons name="folder-open-outline" size={14} color={COLORS.textSecondary} />
                <Text style={styles.secondaryActionText}>Saved Tab</Text>
              </Pressable>
              <Pressable
                style={styles.iconOnlyBtn}
                accessibilityRole="button"
                accessibilityLabel="Remove download from list"
                onPress={() => removeQueueItem(item.id)}
              >
                <Ionicons name="trash-outline" size={16} color={COLORS.textMuted} />
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                testID="btn-retry-download"
                accessibilityRole="button"
                accessibilityLabel="Retry download"
                style={styles.primaryActionBtn}
                onPress={() => void retryDownload(item.id)}
              >
                <Ionicons name="refresh" size={14} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Retry</Text>
              </Pressable>
              <Pressable
                style={styles.iconOnlyBtn}
                accessibilityRole="button"
                accessibilityLabel="Remove download from list"
                onPress={() => removeQueueItem(item.id)}
              >
                <Ionicons name="trash-outline" size={16} color={COLORS.textMuted} />
              </Pressable>
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container} testID="screen-downloads">
      {/* Top Overview Panel */}
      <View style={styles.headerPanel}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.screenTitle}>Download Manager</Text>
            <Text style={styles.screenSubtitle}>
              {queue.nativeBackgroundSupported
                ? 'Native Background Service Active'
                : 'Live Transfer Queue & Telemetry'}
            </Text>
          </View>
          {hasFinishedItems ? (
            <Pressable
              testID="btn-clear-completed"
                accessibilityRole="button"
                accessibilityLabel="Clear finished downloads"
              style={styles.clearBtn}
              onPress={clearCompletedDownloads}
            >
              <Ionicons name="sparkles-outline" size={13} color={COLORS.textSecondary} />
              <Text style={styles.clearBtnText}>Clear Done</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.statsBar}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>ACTIVE</Text>
            <Text style={styles.statNumber} testID="downloads-active-count">
              {queue.activeCount}
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>LIVE SPEED</Text>
            <Text style={styles.statSpeed} testID="downloads-total-speed">
              {formatSpeed(queue.totalSpeedBps)}
            </Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>COMPLETED</Text>
            <Text style={styles.statNumber} testID="downloads-completed-count">
              {queue.completedCount}
            </Text>
          </View>
        </View>

        {notificationPermission !== 'granted' ? (
          <View style={styles.notifPrompt}>
            <Ionicons name="notifications-off-outline" size={16} color={COLORS.warning} />
            <Text style={styles.notifPromptText}>
              Turn on alerts to monitor background progress in your status bar.
            </Text>
            <Pressable
              testID="downloads-enable-notif-btn"
                accessibilityRole="button"
                accessibilityLabel="Allow download notifications"
              style={styles.notifPromptBtn}
              onPress={onRequestNotifications}
            >
              <Text style={styles.notifPromptBtnText}>Allow</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {queue.items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            testID="downloads-empty-state"
            icon="cloud-download-outline"
            title="No Active Downloads"
            message="Start any video or MP3 download from Home. Transfers continue in the background with live speed and remaining size tracking."
            actionLabel="Paste Link on Home"
            actionTestID="downloads-go-home-btn"
            onAction={onGoToHome}
          />
        </View>
      ) : (
        <FlatList
          data={queue.items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews
        />
      )}
    </View>
  );
};

const createStyles = () => StyleSheet.create({
  container: {
    flex: 1,
  },
  headerPanel: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  screenTitle: {
    color: COLORS.textPrimary,
    ...TYPE.title,
  },
  screenSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 3,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorderLight,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  clearBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  statsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBg,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.lg,
    ...SHADOWS.card,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.cardBorder,
  },
  statLabel: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  statNumber: {
    color: COLORS.textPrimary,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statSpeed: {
    color: COLORS.accentPrimary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  notifPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    backgroundColor: 'rgba(251, 191, 36, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.25)',
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  notifPromptText: {
    flex: 1,
    color: COLORS.warning,
    fontSize: 11.5,
    lineHeight: 16,
  },
  notifPromptBtn: {
    backgroundColor: COLORS.warning,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  notifPromptBtnText: {
    color: COLORS.onGold,
    fontSize: 11.5,
    fontWeight: '800',
  },
  listContent: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.cardBg,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: SPACING.lg,
    ...SHADOWS.card,
  },
  cardHeader: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cardBgLight,
  },
  thumbFallback: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    justifyContent: 'center',
  },
  metaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
    gap: 8,
  },
  platformChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.cardBgLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  platformChipText: {
    color: COLORS.textSecondary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  itemTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  progressSection: {
    marginBottom: 12,
  },
  progressTrack: {
    height: 8,
    backgroundColor: COLORS.cardBgElevated,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  telemetryGrid: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    paddingVertical: SPACING.md,
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  telemetryCell: {
    flex: 1,
    alignItems: 'center',
  },
  telemetryLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  telemetryValue: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  telemetryValueAccent: {
    color: COLORS.accentPrimary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  subTelemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  subTelemetryText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 11.5,
  },
  etaBadge: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: COLORS.cardBgLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    marginBottom: 10,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 11.5,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accentPrimary,
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  secondaryActionBtn: {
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
    borderRadius: RADIUS.md,
  },
  secondaryActionText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  successActionBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.successSoft,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.3)',
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  successActionText: {
    color: COLORS.success,
    fontSize: 12.5,
    fontWeight: '700',
  },
  dangerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.28)',
    paddingHorizontal: 14,
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  dangerActionText: {
    color: COLORS.danger,
    fontSize: 12.5,
    fontWeight: '700',
  },
  iconOnlyBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cardBgLight,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    justifyContent: 'center',
  },
});
let styles = createStyles();
registerThemeStyles(() => {
  styles = createStyles();
});

