import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { DownloadTask } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { MediaPreviewCard } from '../components/media-preview-card';
import { PlatformBadge } from '../components/platform-badge';
import {
  downloadMediaItem,
  shareLocalFile,
} from '../services/media-downloader';
import type { DownloadProgressInfo } from '../services/media-downloader';
import { resolveMediaUrl } from '../services/media-resolver';
import {
  detectPlatform,
  extractUrlFromInput,
} from '../services/platform-detector';
import type {
  AppSettings,
  DownloadRecord,
  MediaItem,
  ResolvedMedia,
  SocialPlatform,
} from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const BRAND_LOGO = require('../../assets/splash-icon.png');

const SUPPORTED_PLATFORMS: SocialPlatform[] = [
  'tiktok',
  'instagram',
  'twitter',
  'reddit',
  'youtube',
  'facebook',
  'direct',
];

interface HomeScreenProps {
  settings: AppSettings;
  onDownloadComplete: (record: DownloadRecord) => void;
  onOpenSettings: () => void;
}

export function HomeScreen({
  settings,
  onDownloadComplete,
  onOpenSettings,
}: HomeScreenProps) {
  const [urlInput, setUrlInput] = useState('');
  const [resolving, setResolving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resolved, setResolved] = useState<ResolvedMedia | null>(null);
  const [activeDownloadId, setActiveDownloadId] = useState<string | null>(null);
  const [progress, setProgress] = useState<DownloadProgressInfo | null>(null);
  const [completedIds, setCompletedIds] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const activeTaskRef = useRef<DownloadTask | null>(null);

  const detectedPlatform = useMemo(() => {
    const extracted = extractUrlFromInput(urlInput);
    return extracted ? detectPlatform(extracted) : null;
  }, [urlInput]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handlePaste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text.trim()) {
        showToast('Clipboard kosong.');
        return;
      }
      setUrlInput(text.trim());
      setErrorMessage(null);
      Haptics.selectionAsync().catch(() => {});
    } catch {
      showToast('Gagal membaca clipboard.');
    }
  };

  const handleClear = () => {
    setUrlInput('');
    setResolved(null);
    setErrorMessage(null);
    setCompletedIds({});
  };

  const handleResolve = async () => {
    Keyboard.dismiss();
    if (!urlInput.trim()) {
      setErrorMessage('Tempel link foto atau video terlebih dahulu.');
      return;
    }

    setResolving(true);
    setErrorMessage(null);
    setResolved(null);
    setCompletedIds({});

    try {
      const result = await resolveMediaUrl(urlInput, settings);
      setResolved(result);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mengambil media dari link tersebut.';
      setErrorMessage(msg);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setResolving(false);
    }
  };

  const handleDownloadItem = async (item: MediaItem) => {
    if (!resolved) return;

    setActiveDownloadId(item.id);
    setProgress({ bytesWritten: 0, totalBytes: -1, progress: -1 });
    setErrorMessage(null);

    try {
      const result = await downloadMediaItem(item, resolved.title, {
        saveToGallery: settings.autoSaveToGallery,
        onProgress: (info) => setProgress(info),
        onTaskCreated: (task) => {
          activeTaskRef.current = task;
        },
      });

      const record: DownloadRecord = {
        id: `${Date.now()}-${item.id}`,
        platform: resolved.platform,
        title: resolved.title,
        author: resolved.author,
        type: item.type,
        localUri: result.localUri,
        thumbnailUrl: item.thumbnailUrl || resolved.thumbnailUrl,
        sourceUrl: resolved.sourceUrl,
        savedToGallery: result.savedToGallery,
        sizeBytes: result.sizeBytes,
        createdAt: new Date().toISOString(),
      };

      setCompletedIds((prev) => ({ ...prev, [item.id]: result.localUri }));
      onDownloadComplete(record);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      showToast(
        result.savedToGallery
          ? 'Tersimpan ke Galeri (album Sosmed Saver).'
          : 'Unduhan selesai. Tersimpan di aplikasi.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unduhan gagal.';
      if (!msg.toLowerCase().includes('batal') && !msg.toLowerCase().includes('abort')) {
        Alert.alert('Unduhan Gagal', msg);
      }
    } finally {
      activeTaskRef.current = null;
      setActiveDownloadId(null);
      setProgress(null);
    }
  };

  const handleCancelDownload = () => {
    activeTaskRef.current?.cancel();
    activeTaskRef.current = null;
    setActiveDownloadId(null);
    setProgress(null);
    showToast('Unduhan dibatalkan.');
  };

  const handleShareFile = async (localUri: string) => {
    try {
      await shareLocalFile(localUri);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membagikan file.';
      Alert.alert('Gagal Membagikan', msg);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.hero}>
        <View style={styles.brandRow}>
          <Image source={BRAND_LOGO} style={styles.brandLogo} resizeMode="contain" />
          <View style={styles.brandTextWrap}>
            <View style={styles.titleRow}>
              <Text style={styles.heading}>Sosmed Saver</Text>
              <View style={styles.otaPill}>
                <Text style={styles.otaPillText}>v1.2.0 • FB</Text>
              </View>
            </View>
            <Text style={styles.subheading}>
              Unduh foto & video dari TikTok, Instagram, X, Reddit, Facebook, atau link langsung.
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.inputCard}>
        <View style={styles.inputHeader}>
          <Text style={styles.inputLabel}>Tautan Postingan</Text>
          {detectedPlatform ? <PlatformBadge platform={detectedPlatform} compact /> : null}
        </View>

        <View style={styles.inputWrapper}>
          <TextInput
            style={styles.input}
            value={urlInput}
            onChangeText={(text) => {
              setUrlInput(text);
              if (errorMessage) setErrorMessage(null);
            }}
            placeholder="https://www.tiktok.com/... atau https://www.instagram.com/..."
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            numberOfLines={2}
            returnKeyType="go"
            onSubmitEditing={handleResolve}
          />
        </View>

        <View style={styles.inputActions}>
          <Pressable style={styles.secondaryBtn} onPress={handlePaste}>
            <Ionicons name="clipboard-outline" size={17} color={COLORS.textPrimary} />
            <Text style={styles.secondaryBtnText}>Tempel</Text>
          </Pressable>

          {urlInput.length > 0 ? (
            <Pressable style={styles.clearBtn} onPress={handleClear} accessibilityLabel="Hapus link">
              <Ionicons name="close-circle-outline" size={20} color={COLORS.textSecondary} />
            </Pressable>
          ) : null}

          <Pressable
            style={[styles.fetchBtn, resolving && styles.disabledBtn]}
            disabled={resolving}
            onPress={handleResolve}
          >
            {resolving ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="search-outline" size={18} color={COLORS.white} />
            )}
            <Text style={styles.fetchBtnText}>
              {resolving ? 'Memproses...' : 'Ambil Media'}
            </Text>
          </Pressable>
        </View>
      </View>

      {toastMessage ? (
        <View style={styles.toastBox}>
          <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}

      {errorMessage ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={20} color={COLORS.danger} />
          <View style={styles.errorContent}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            {errorMessage.toLowerCase().includes('cobalt') ? (
              <Pressable onPress={onOpenSettings}>
                <Text style={styles.errorLink}>Buka Pengaturan Cobalt API →</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {resolved ? (
        <MediaPreviewCard
          media={resolved}
          activeDownloadId={activeDownloadId}
          progress={progress}
          completedIds={completedIds}
          onDownloadItem={handleDownloadItem}
          onCancelDownload={handleCancelDownload}
          onShareFile={handleShareFile}
        />
      ) : (
        <View style={styles.supportedCard}>
          <Text style={styles.supportedTitle}>Platform yang Didukung</Text>
          <View style={styles.badgeWrap}>
            {SUPPORTED_PLATFORMS.map((platform) => (
              <PlatformBadge key={platform} platform={platform} />
            ))}
          </View>
          <Text style={styles.supportedHint}>
            Tip: TikTok, Instagram, Facebook, X/Twitter, Reddit, dan link langsung bekerja otomatis.
            Untuk YouTube atau platform lain, tambahkan URL Server Extractor / Cobalt di Pengaturan.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
    paddingBottom: 32,
  },
  hero: {
    gap: 4,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  brandLogo: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
  },
  brandTextWrap: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  otaPill: {
    backgroundColor: COLORS.successSoft,
    borderWidth: 1,
    borderColor: `${COLORS.success}44`,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  otaPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  subheading: {
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  inputCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  inputHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 26,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  inputWrapper: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  input: {
    fontSize: 14,
    color: COLORS.textPrimary,
    minHeight: 52,
    textAlignVertical: 'top',
  },
  inputActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceMuted,
  },
  fetchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  fetchBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.white,
  },
  disabledBtn: {
    opacity: 0.65,
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.successSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: `${COLORS.success}33`,
    padding: SPACING.md,
  },
  toastText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.success,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: `${COLORS.danger}33`,
    padding: SPACING.md,
  },
  errorContent: {
    flex: 1,
    gap: 6,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.danger,
    lineHeight: 19,
  },
  errorLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  supportedCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  supportedTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  supportedHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
});
