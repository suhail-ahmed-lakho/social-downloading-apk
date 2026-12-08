import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Image,
  Pressable,
  ScrollView,
} from 'react-native';
import { Ionicons, Feather, FontAwesome5 } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, RADIUS, SHADOWS, SPACING, TOUCH_TARGET, registerThemeStyles } from '../theme/colors';
import { EmptyState, ScreenHeader } from './ui';
import { DownloadHistoryItem } from '../types';
import { AdBannerSlot } from './AdBannerSlot';
import { showAppAlert } from './AppAlert';

type MediaFilterType = 'all' | 'videos' | 'audio' | 'images';

interface HistoryListProps {
  items: DownloadHistoryItem[];
  onShare: (uri: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onOpenProUpgrade?: () => void;
}

const HistoryItemThumbnail: React.FC<{
  item: DownloadHistoryItem;
  isAudio: boolean;
  isImage: boolean;
}> = ({ item, isAudio, isImage }) => {
  const [hasError, setHasError] = useState(false);

  if (item.thumbnail && !hasError) {
    return (
      <Image
        source={{ uri: item.thumbnail }}
        style={styles.thumb}
        onError={() => setHasError(true)}
      />
    );
  }

  return (
    <View style={[styles.thumb, styles.thumbFallback]}>
      <Ionicons
        name={isAudio ? 'musical-notes' : isImage ? 'image' : 'film'}
        size={18}
        color={COLORS.accentPrimary}
      />
    </View>
  );
};

export const HistoryList: React.FC<HistoryListProps> = ({
  items,
  onShare,
  onDelete,
  onClearAll,
  onOpenProUpgrade,
}) => {
  const [activeFilter, setActiveFilter] = useState<MediaFilterType>('all');

  const confirmClearAll = () => {
    showAppAlert(
      'Clear History',
      'Are you sure you want to remove all items from download history?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear All', style: 'destructive', onPress: onClearAll },
      ]
    );
  };

  const isItemAudio = (item: DownloadHistoryItem): boolean => {
    const uri = (item.localUri || '').toLowerCase();
    const title = (item.title || '').toLowerCase();
    return (
      uri.endsWith('.mp3') ||
      uri.endsWith('.m4a') ||
      item.platform === 'youtube_music' ||
      title.includes('song') ||
      title.includes('audio') ||
      title.includes('mp3')
    );
  };

  const isItemImage = (item: DownloadHistoryItem): boolean => {
    const uri = (item.localUri || '').toLowerCase();
    const title = (item.title || '').toLowerCase();
    return (
      uri.endsWith('.jpg') ||
      uri.endsWith('.jpeg') ||
      uri.endsWith('.png') ||
      uri.endsWith('.webp') ||
      title.includes('photo') ||
      title.includes('image') ||
      title.includes('pin')
    );
  };

  const isItemVideo = (item: DownloadHistoryItem): boolean => !isItemAudio(item) && !isItemImage(item);

  const { videoCount, audioCount, imageCount, filteredItems } = useMemo(() => {
    const videos = items.filter(isItemVideo);
    const audio = items.filter(isItemAudio);
    const images = items.filter(isItemImage);
    return {
      videoCount: videos.length,
      audioCount: audio.length,
      imageCount: images.length,
      filteredItems:
        activeFilter === 'videos'
          ? videos
          : activeFilter === 'audio'
            ? audio
            : activeFilter === 'images'
              ? images
              : items,
    };
    // Classification helpers are pure functions of each item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilter, items]);

  const getPlatformIcon = (platform: string) => {
    switch (platform) {
      case 'tiktok':
        return <FontAwesome5 name="tiktok" size={10} color={COLORS.accentPrimary} />;
      case 'instagram':
        return <FontAwesome5 name="instagram" size={10} color={COLORS.accentPrimary} />;
      case 'youtube':
      case 'youtube_music':
        return <FontAwesome5 name="youtube" size={10} color={COLORS.accentPrimary} />;
      case 'pinterest':
        return <FontAwesome5 name="pinterest" size={10} color={COLORS.pinterest || '#E60023'} />;
      default:
        return <Feather name="video" size={10} color={COLORS.textMuted} />;
    }
  };

  const renderItem = ({ item }: { item: DownloadHistoryItem }) => {
    const formattedDate = new Date(item.createdAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const isAudio = isItemAudio(item);
    const isImage = isItemImage(item);

    const sizeMb = item.fileSize
      ? `${(item.fileSize / 1024 / 1024).toFixed(1)} MB`
      : 'Saved in Gallery';

    return (
      <View style={styles.itemCard}>
        <View style={styles.thumbWrapper}>
          <HistoryItemThumbnail item={item} isAudio={isAudio} isImage={isImage} />
          <View style={styles.platformBadge}>{getPlatformIcon(item.platform)}</View>
        </View>

        <View style={styles.itemDetails}>
          <Text style={styles.itemTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.itemMeta} numberOfLines={1}>
            {item.author ? `${item.author} • ` : ''}
            {isAudio ? 'Audio • ' : isImage ? 'Image • ' : 'Video • '}
            {sizeMb}
          </Text>
          <Text style={styles.itemDate}>{formattedDate}</Text>
        </View>

        <View style={styles.itemActions}>
          <Pressable
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={`Share ${item.title}`}
            onPress={() => onShare(item.localUri)}
          >
            <Ionicons name="share-social-outline" size={15} color={COLORS.accentPrimary} />
          </Pressable>

          <Pressable
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${item.title} from saved media`}
            onPress={() => onDelete(item.id)}
          >
            <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
          </Pressable>
        </View>
      </View>
    );
  };

  if (items.length === 0) {
    return (
      <View style={styles.container} testID="screen-history">
        <ScreenHeader title="Saved Media" subtitle="Your downloaded videos, audio, and images" />
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="folder-open-outline"
            title="No Downloaded Media Yet"
            message="Paste a TikTok, Instagram Reel, YouTube, or Pinterest link on Home to save high-quality media straight to your gallery."
          />
        </View>
        <AdBannerSlot placement="saved" style={{ marginTop: SPACING.lg }} onPress={onOpenProUpgrade} />
      </View>
    );
  }

  const filterChips: { id: MediaFilterType; label: string; count: number; icon: any }[] = [
    { id: 'all', label: 'All', count: items.length, icon: 'layers-outline' },
    { id: 'videos', label: 'Videos', count: videoCount, icon: 'film-outline' },
    { id: 'audio', label: 'Audio', count: audioCount, icon: 'musical-notes-outline' },
    { id: 'images', label: 'Images', count: imageCount, icon: 'images-outline' },
  ];

  return (
    <View style={styles.container} testID="screen-history">
      <ScreenHeader
        title={`Saved Media (${items.length})`}
        subtitle="Your downloaded videos, audio, and images"
        right={
          <Pressable
            style={styles.clearAllBtn}
            onPress={confirmClearAll}
            accessibilityRole="button"
            accessibilityLabel="Clear all saved media history"
          >
            <Text style={styles.clearAllText}>Clear All</Text>
          </Pressable>
        }
      />

      {/* Filter Chips Bar */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filtersScroll}
        contentContainerStyle={styles.filtersBar}
      >
        {filterChips.map((chip) => {
          const isSelected = activeFilter === chip.id;
          return (
            <Pressable
              key={chip.id}
              style={[styles.filterChip, isSelected && styles.filterChipActive]}
              accessibilityRole="button"
              accessibilityLabel={`Show ${chip.label.toLowerCase()} (${chip.count})`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                setActiveFilter(chip.id);
              }}
            >
              <Ionicons
                name={chip.icon}
                size={12}
                color={isSelected ? COLORS.onAccent : COLORS.textMuted}
              />
              <Text style={[styles.filterChipText, isSelected && styles.filterChipTextActive]}>
                {chip.label} ({chip.count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Ad Placement Hook */}
      <AdBannerSlot placement="saved" style={{ marginBottom: 12 }} onPress={onOpenProUpgrade} />

      {filteredItems.length === 0 ? (
        <View style={styles.filterEmptyBox}>
          <Ionicons name="funnel-outline" size={26} color={COLORS.textMuted} />
          <Text style={styles.filterEmptyText}>
            No {activeFilter} found in your downloaded media.
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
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
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  clearAllBtn: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.dangerSoft,
  },
  clearAllText: {
    fontSize: 12.5,
    color: COLORS.danger,
    fontWeight: '800',
  },
  // Fixed-height strip: without flexGrow/flexShrink locks the horizontal
  // ScrollView stretches to fill leftover column space when the filtered
  // list is empty, turning the chips into giant vertical capsules.
  filtersScroll: {
    flexGrow: 0,
    flexShrink: 0,
    height: TOUCH_TARGET + SPACING.md,
  },
  filtersBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.md,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    height: TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  filterChipActive: {
    backgroundColor: COLORS.accentPrimary,
    borderColor: COLORS.accentPrimary,
  },
  filterChipText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: COLORS.onAccent,
    fontWeight: '700',
  },
  filterEmptyBox: {
    flex: 1,
    paddingVertical: 40,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  filterEmptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  listContent: {
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xxxl,
  },
  itemCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.cardBg,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    ...SHADOWS.card,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    gap: SPACING.md,
  },
  thumbWrapper: {
    width: 68,
    height: 68,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    backgroundColor: COLORS.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(17, 16, 16, 0.82)',
    padding: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  itemDetails: {
    flex: 1,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 19,
    marginBottom: 4,
  },
  itemMeta: {
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.textSecondary,
    marginBottom: 3,
  },
  itemDate: {
    fontSize: 11.5,
    lineHeight: 15,
    color: COLORS.textMuted,
  },
  itemActions: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  actionBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    backgroundColor: COLORS.cardBgLight,
    alignItems: 'center',
    justifyContent: 'center',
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
