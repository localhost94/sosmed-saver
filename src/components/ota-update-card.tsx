import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  checkForOtaUpdate,
  checkLatestGithubRelease,
  downloadAndApplyOtaUpdate,
  getOtaInfo,
} from '../services/ota-updater';
import type { GithubReleaseInfo } from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

export function OtaUpdateCard() {
  const info = getOtaInfo();
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [githubRelease, setGithubRelease] = useState<GithubReleaseInfo | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    setStatusText(null);
    setUpdateReady(false);

    try {
      const [otaResult, releaseInfo] = await Promise.all([
        checkForOtaUpdate(),
        checkLatestGithubRelease().catch(() => null),
      ]);

      setStatusText(otaResult.message);
      setUpdateReady(otaResult.status === 'update-available');
      setGithubRelease(releaseInfo);
    } finally {
      setChecking(false);
    }
  };

  const handleApplyOta = async () => {
    setApplying(true);
    try {
      await downloadAndApplyOtaUpdate();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menerapkan update OTA.';
      setStatusText(msg);
    } finally {
      setApplying(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="cloud-download-outline" size={20} color={COLORS.primary} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>Update OTA (Over-The-Air)</Text>
          <Text style={styles.subtitle}>
            Perbarui aplikasi tanpa install ulang APK
          </Text>
        </View>
      </View>

      <View style={styles.metaGrid}>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>Versi App</Text>
          <Text style={styles.metaValue}>v{info.appVersion}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>Runtime</Text>
          <Text style={styles.metaValue}>{info.runtimeVersion}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>Channel</Text>
          <Text style={styles.metaValue}>{info.channel}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>Bundle</Text>
          <Text style={styles.metaValue}>
            {info.isEmbeddedLaunch ? 'Bawaan' : info.updateId?.slice(0, 8) ?? 'OTA'}
          </Text>
        </View>
      </View>

      {statusText ? (
        <View style={styles.statusBox}>
          <Text style={styles.statusText}>{statusText}</Text>
        </View>
      ) : null}

      {githubRelease && githubRelease.hasNewerVersion ? (
        <Pressable
          style={styles.releaseBanner}
          onPress={() => Linking.openURL(githubRelease.apkDownloadUrl || githubRelease.htmlUrl)}
        >
          <Ionicons name="sparkles-outline" size={16} color={COLORS.warning} />
          <Text style={styles.releaseText}>
            APK baru {githubRelease.tagName} tersedia di GitHub Releases — ketuk untuk unduh
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.buttonRow}>
        <Pressable
          style={[styles.primaryBtn, (checking || applying) && styles.disabled]}
          disabled={checking || applying}
          onPress={handleCheck}
        >
          {checking ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <Ionicons name="refresh-outline" size={18} color={COLORS.white} />
          )}
          <Text style={styles.primaryBtnText}>
            {checking ? 'Memeriksa...' : 'Cek Update OTA'}
          </Text>
        </Pressable>

        {updateReady ? (
          <Pressable
            style={[styles.applyBtn, applying && styles.disabled]}
            disabled={applying}
            onPress={handleApplyOta}
          >
            {applying ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="download-outline" size={18} color={COLORS.white} />
            )}
            <Text style={styles.primaryBtnText}>
              {applying ? 'Mengunduh...' : 'Pasang & Muat Ulang'}
            </Text>
          </Pressable>
        ) : null}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  metaCell: {
    flexGrow: 1,
    minWidth: '45%',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
  },
  metaLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  statusBox: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
  },
  statusText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  releaseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.warningSoft,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: `${COLORS.warning}44`,
  },
  releaseText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.warning,
  },
  buttonRow: {
    gap: SPACING.sm,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    minHeight: 44,
    borderRadius: RADIUS.md,
  },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.success,
    minHeight: 44,
    borderRadius: RADIUS.md,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.6,
  },
});
