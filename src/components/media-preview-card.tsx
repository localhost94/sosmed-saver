import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatBytes } from '../services/media-downloader';
import type { DownloadProgressInfo } from '../services/media-downloader';
import type { MediaItem, ResolvedMedia } from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';
import { PlatformBadge } from './platform-badge';

interface MediaPreviewCardProps {
  media: ResolvedMedia;
  activeDownloadId: string | null;
  progress: DownloadProgressInfo | null;
  completedIds: Record<string, string>;
  onDownloadItem: (item: MediaItem) => void;
  onCancelDownload: () => void;
  onShareFile: (localUri: string) => void;
}

export function MediaPreviewCard({
  media,
  activeDownloadId,
  progress,
  completedIds,
  onDownloadItem,
  onCancelDownload,
  onShareFile,
}: MediaPreviewCardProps) {
  const isAnyDownloading = activeDownloadId !== null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {media.thumbnailUrl ? (
          <Image source={{ uri: media.thumbnailUrl }} style={styles.thumbnail} resizeMode="cover" />
        ) : (
          <View style={[styles.thumbnail, styles.thumbnailFallback]}>
            <Ionicons name="film-outline" size={28} color={COLORS.textMuted} />
          </View>
        )}

        <View style={styles.meta}>
          <PlatformBadge platform={media.platform} compact />
          <Text style={styles.title} numberOfLines={2}>
            {media.title}
          </Text>
          {media.author ? (
            <Text style={styles.author} numberOfLines={1}>
              {media.author}
            </Text>
          ) : null}
          <Text style={styles.provider}>Sumber: {media.provider}</Text>
        </View>
      </View>

      <View style={styles.divider} />

      <Text style={styles.sectionLabel}>
        Pilih media untuk diunduh ({media.items.length})
      </Text>

      <View style={styles.itemList}>
        {media.items.map((item) => {
          const isDownloadingThis = activeDownloadId === item.id;
          const localUri = completedIds[item.id];
          const iconName =
            item.type === 'video'
              ? 'videocam-outline'
              : item.type === 'audio'
                ? 'musical-notes-outline'
                : 'image-outline';

          return (
            <View key={item.id} style={styles.itemRow}>
              <View style={styles.itemInfo}>
                <View style={styles.itemIconBox}>
                  <Ionicons name={iconName} size={18} color={COLORS.primary} />
                </View>
                <View style={styles.itemTextWrap}>
                  <Text style={styles.itemLabel} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={styles.itemSub}>
                    {item.extension.toUpperCase()}
                    {item.width && item.height ? ` • ${item.width}x${item.height}` : ''}
                    {isDownloadingThis && progress
                      ? progress.progress >= 0
                        ? ` • ${Math.round(progress.progress * 100)}% (${formatBytes(progress.bytesWritten)})`
                        : ` • ${formatBytes(progress.bytesWritten)}`
                      : ''}
                  </Text>
                  {isDownloadingThis ? (
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width:
                              progress && progress.progress >= 0
                                ? `${Math.max(5, Math.round(progress.progress * 100))}%`
                                : '40%',
                          },
                        ]}
                      />
                    </View>
                  ) : null}
                </View>
              </View>

              {isDownloadingThis ? (
                <Pressable
                  style={[styles.actionBtn, styles.cancelBtn]}
                  onPress={onCancelDownload}
                  accessibilityRole="button"
                  accessibilityLabel="Batalkan unduhan"
                >
                  <ActivityIndicator size="small" color={COLORS.danger} />
                  <Text style={styles.cancelBtnText}>Batal</Text>
                </Pressable>
              ) : localUri ? (
                <Pressable
                  style={[styles.actionBtn, styles.shareBtn]}
                  onPress={() => onShareFile(localUri)}
                  accessibilityRole="button"
                  accessibilityLabel="Bagikan file"
                >
                  <Ionicons name="share-social-outline" size={16} color={COLORS.success} />
                  <Text style={styles.shareBtnText}>Bagikan</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={[
                    styles.actionBtn,
                    styles.downloadBtn,
                    isAnyDownloading && styles.disabledBtn,
                  ]}
                  disabled={isAnyDownloading}
                  onPress={() => onDownloadItem(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Unduh ${item.label}`}
                >
                  <Ionicons name="download-outline" size={16} color={COLORS.white} />
                  <Text style={styles.downloadBtnText}>Unduh</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  thumbnail: {
    width: 84,
    height: 84,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
  },
  thumbnailFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
    lineHeight: 20,
  },
  author: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  provider: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  itemList: {
    gap: SPACING.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    padding: SPACING.md,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
  },
  itemInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  itemIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTextWrap: {
    flex: 1,
    gap: 3,
  },
  itemLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  itemSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  progressTrack: {
    height: 5,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.md,
    minHeight: 38,
    borderRadius: RADIUS.sm,
  },
  downloadBtn: {
    backgroundColor: COLORS.primary,
  },
  downloadBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '600',
  },
  shareBtn: {
    backgroundColor: COLORS.successSoft,
    borderWidth: 1,
    borderColor: `${COLORS.success}44`,
  },
  shareBtnText: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
  },
  cancelBtn: {
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: `${COLORS.danger}44`,
  },
  cancelBtnText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  disabledBtn: {
    opacity: 0.45,
  },
});
