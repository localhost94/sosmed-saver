import React, { useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { formatBytes } from '../services/media-downloader';
import type { DownloadRecord } from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';
import { PlatformBadge } from './platform-badge';

interface HistoryDetailModalProps {
  record: DownloadRecord | null;
  onClose: () => void;
  onShare: (record: DownloadRecord) => void;
  onDelete: (record: DownloadRecord) => void;
}

function formatFullDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function InAppVideoStage({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.play();
  });

  return (
    <View style={styles.mediaStage}>
      <VideoView
        style={styles.videoView}
        player={player}
        nativeControls
        contentFit="contain"
        surfaceType="textureView"
        fullscreenOptions={{ enable: true }}
      />
    </View>
  );
}

function InAppAudioStage({ uri, thumbnailUrl }: { uri: string; thumbnailUrl?: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  const togglePlay = () => {
    if (isPlaying) {
      player.pause();
    } else {
      player.play();
    }
  };

  return (
    <View style={[styles.mediaStage, styles.audioStage]}>
      {thumbnailUrl ? (
        <Image source={{ uri: thumbnailUrl }} style={styles.audioCover} resizeMode="cover" />
      ) : (
        <View style={[styles.audioCover, styles.audioCoverFallback]}>
          <Ionicons name="musical-notes" size={42} color={COLORS.primary} />
        </View>
      )}
      <Pressable style={styles.audioPlayBtn} onPress={togglePlay}>
        <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color={COLORS.white} />
        <Text style={styles.audioPlayText}>{isPlaying ? 'Jeda Audio' : 'Putar Audio'}</Text>
      </Pressable>
    </View>
  );
}

export function HistoryDetailModal({
  record,
  onClose,
  onShare,
  onDelete,
}: HistoryDetailModalProps) {
  const [copied, setCopied] = useState(false);

  const fileExists = useMemo(() => {
    if (!record) return false;
    try {
      return new File(record.localUri).exists;
    } catch {
      return false;
    }
  }, [record]);

  if (!record) return null;

  const handleCopySource = async () => {
    await Clipboard.setStringAsync(record.sourceUrl);
    Haptics.selectionAsync().catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const mediaTypeLabel =
    record.type === 'video' ? 'Video' : record.type === 'audio' ? 'Audio' : 'Foto';

  return (
    <Modal
      visible={Boolean(record)}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <View style={styles.topBar}>
          <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Tutup detail">
            <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.topBarTitle}>Detail Unduhan</Text>
          <View style={styles.topBarSpacer} />
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {!fileExists ? (
            <View style={[styles.mediaStage, styles.missingStage]}>
              <Ionicons name="alert-circle-outline" size={36} color={COLORS.textMuted} />
              <Text style={styles.missingText}>
                File lokal sudah dihapus dari penyimpanan aplikasi.
              </Text>
            </View>
          ) : record.type === 'video' ? (
            <InAppVideoStage uri={record.localUri} />
          ) : record.type === 'audio' ? (
            <InAppAudioStage uri={record.localUri} thumbnailUrl={record.thumbnailUrl} />
          ) : (
            <View style={styles.mediaStage}>
              <Image
                source={{ uri: record.localUri }}
                style={styles.fullImage}
                resizeMode="contain"
              />
            </View>
          )}

          <View style={styles.detailCard}>
            <View style={styles.badgeRow}>
              <PlatformBadge platform={record.platform} />
              <View style={styles.typeChip}>
                <Text style={styles.typeChipText}>{mediaTypeLabel}</Text>
              </View>
              {record.savedToGallery ? (
                <View style={styles.galleryChip}>
                  <Ionicons name="checkmark-circle" size={13} color={COLORS.success} />
                  <Text style={styles.galleryChipText}>Di Galeri</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.title}>{record.title}</Text>
            {record.author ? <Text style={styles.author}>{record.author}</Text> : null}

            <View style={styles.divider} />

            <View style={styles.infoGrid}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Diunduh</Text>
                <Text style={styles.infoValue}>{formatFullDate(record.createdAt)}</Text>
              </View>
              {record.sizeBytes ? (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Ukuran</Text>
                  <Text style={styles.infoValue}>{formatBytes(record.sizeBytes)}</Text>
                </View>
              ) : null}
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Penyimpanan</Text>
                <Text style={styles.infoValue}>
                  {record.savedToGallery ? 'Galeri (Sosmed Saver) + App' : 'Penyimpanan Aplikasi'}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.sourceSection}>
              <Text style={styles.infoLabel}>Tautan Sumber</Text>
              <Text style={styles.sourceUrl} numberOfLines={2}>
                {record.sourceUrl}
              </Text>
              <View style={styles.sourceActions}>
                <Pressable style={styles.smallBtn} onPress={handleCopySource}>
                  <Ionicons
                    name={copied ? 'checkmark-outline' : 'copy-outline'}
                    size={15}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.smallBtnText}>{copied ? 'Tersalin' : 'Salin Link'}</Text>
                </Pressable>
                <Pressable
                  style={styles.smallBtn}
                  onPress={() => Linking.openURL(record.sourceUrl).catch(() => {})}
                >
                  <Ionicons name="open-outline" size={15} color={COLORS.primary} />
                  <Text style={[styles.smallBtnText, { color: COLORS.primary }]}>Buka Asli</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>

        <View style={styles.bottomBar}>
          <Pressable
            style={[styles.primaryAction, !fileExists && styles.disabledBtn]}
            disabled={!fileExists}
            onPress={() => onShare(record)}
          >
            <Ionicons name="share-social-outline" size={18} color={COLORS.white} />
            <Text style={styles.primaryActionText}>Bagikan</Text>
          </Pressable>
          <Pressable
            style={styles.dangerAction}
            onPress={() => {
              onClose();
              onDelete(record);
            }}
          >
            <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
            <Text style={styles.dangerActionText}>Hapus</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const TOP_INSET =
  Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 40) : 48;
const BOTTOM_INSET = Platform.OS === 'android' ? 44 : 24;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: TOP_INSET,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  topBarSpacer: {
    width: 40,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: 24,
  },
  mediaStage: {
    width: '100%',
    height: 360,
    backgroundColor: '#0F172A',
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoView: {
    width: '100%',
    height: '100%',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  audioStage: {
    height: 240,
    gap: SPACING.lg,
    padding: SPACING.xl,
  },
  audioCover: {
    width: 112,
    height: 112,
    borderRadius: RADIUS.lg,
  },
  audioCoverFallback: {
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.xl,
    minHeight: 44,
    borderRadius: RADIUS.full,
  },
  audioPlayText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  missingStage: {
    height: 180,
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
  },
  missingText: {
    color: '#CBD5E1',
    fontSize: 13,
    textAlign: 'center',
  },
  detailCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  typeChip: {
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  galleryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.successSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  galleryChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.success,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  author: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  infoGrid: {
    gap: SPACING.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  sourceSection: {
    gap: SPACING.xs,
  },
  sourceUrl: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
  sourceActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    minHeight: 36,
    borderRadius: RADIUS.sm,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: BOTTOM_INSET,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  primaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    minHeight: 46,
    borderRadius: RADIUS.md,
  },
  primaryActionText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
  dangerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: `${COLORS.danger}33`,
    paddingHorizontal: SPACING.lg,
    minHeight: 46,
    borderRadius: RADIUS.md,
  },
  dangerActionText: {
    color: COLORS.danger,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.45,
  },
});
