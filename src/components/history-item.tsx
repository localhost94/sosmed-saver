import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatBytes } from '../services/media-downloader';
import type { DownloadRecord } from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';
import { PlatformBadge } from './platform-badge';

interface HistoryItemProps {
  record: DownloadRecord;
  onPress: (record: DownloadRecord) => void;
  onShare: (record: DownloadRecord) => void;
  onDelete: (record: DownloadRecord) => void;
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function HistoryItem({ record, onPress, onShare, onDelete }: HistoryItemProps) {
  const fallbackIcon =
    record.type === 'video'
      ? 'videocam-outline'
      : record.type === 'audio'
        ? 'musical-notes-outline'
        : 'image-outline';

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => onPress(record)}
      accessibilityRole="button"
      accessibilityLabel={`Lihat detail ${record.title}`}
    >
      <View style={styles.thumbWrap}>
        {record.thumbnailUrl ? (
          <Image source={{ uri: record.thumbnailUrl }} style={styles.thumb} resizeMode="cover" />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <Ionicons name={fallbackIcon} size={22} color={COLORS.textMuted} />
          </View>
        )}
        {record.type === 'video' || record.type === 'audio' ? (
          <View style={styles.playOverlay}>
            <Ionicons name="play" size={14} color={COLORS.white} />
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <View style={styles.topRow}>
          <PlatformBadge platform={record.platform} compact />
          {record.savedToGallery ? (
            <View style={styles.galleryTag}>
              <Ionicons name="checkmark-circle" size={12} color={COLORS.success} />
              <Text style={styles.galleryText}>Galeri</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {record.title}
        </Text>
        <Text style={styles.meta}>
          {formatDate(record.createdAt)}
          {record.sizeBytes ? ` • ${formatBytes(record.sizeBytes)}` : ''}
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable
          style={styles.iconBtn}
          onPress={() => onShare(record)}
          accessibilityLabel="Bagikan"
        >
          <Ionicons name="share-social-outline" size={18} color={COLORS.primary} />
        </Pressable>
        <Pressable
          style={styles.iconBtn}
          onPress={() => onDelete(record)}
          accessibilityLabel="Hapus"
        >
          <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  cardPressed: {
    backgroundColor: COLORS.surfaceMuted,
  },
  thumbWrap: {
    position: 'relative',
    width: 60,
    height: 60,
  },
  playOverlay: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 24,
    height: 24,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceMuted,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  galleryTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  galleryText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.success,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  meta: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  actions: {
    flexDirection: 'column',
    gap: SPACING.xs,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
