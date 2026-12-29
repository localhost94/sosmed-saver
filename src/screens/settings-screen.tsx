import React, { useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { OtaUpdateCard } from '../components/ota-update-card';
import type { AppSettings, VideoQualityPreference } from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const QUALITY_OPTIONS: Array<{ value: VideoQualityPreference; label: string }> = [
  { value: 'max', label: 'Maksimal' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' },
];

interface SettingsScreenProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
}

export function SettingsScreen({ settings, onUpdateSettings }: SettingsScreenProps) {
  const [cobaltUrl, setCobaltUrl] = useState(settings.cobaltApiUrl);
  const [cobaltKey, setCobaltKey] = useState(settings.cobaltApiKey);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSaveCobalt = () => {
    onUpdateSettings({
      ...settings,
      cobaltApiUrl: cobaltUrl.trim(),
      cobaltApiKey: cobaltKey.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Pengaturan</Text>

      <OtaUpdateCard />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Preferensi Unduhan</Text>

        <View style={styles.switchRow}>
          <View style={styles.switchTextWrap}>
            <Text style={styles.rowLabel}>Simpan otomatis ke Galeri</Text>
            <Text style={styles.rowHint}>
              Simpan foto & video langsung ke album Sosmed Saver
            </Text>
          </View>
          <Switch
            value={settings.autoSaveToGallery}
            onValueChange={(value) =>
              onUpdateSettings({ ...settings, autoSaveToGallery: value })
            }
            trackColor={{ false: COLORS.border, true: `${COLORS.primary}88` }}
            thumbColor={settings.autoSaveToGallery ? COLORS.primary : COLORS.surface}
          />
        </View>

        <View style={styles.divider} />

        <Text style={styles.rowLabel}>Kualitas Video Pilihan</Text>
        <View style={styles.qualityRow}>
          {QUALITY_OPTIONS.map((opt) => {
            const selected = settings.videoQuality === opt.value;
            return (
              <Pressable
                key={opt.value}
                style={[styles.qualityPill, selected && styles.qualityPillActive]}
                onPress={() => onUpdateSettings({ ...settings, videoQuality: opt.value })}
              >
                <Text
                  style={[
                    styles.qualityPillText,
                    selected && styles.qualityPillTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Server Extractor (Sosmed Server / Cobalt API)</Text>
        <Text style={styles.rowHint}>
          Masukkan URL Sosmed Server (Go self-hosted di Server Kusuma) atau instance Cobalt v10
          untuk mendukung unduhan Instagram, Facebook, Pinterest, dan lainnya secara stabil.
        </Text>

        <TextInput
          style={styles.input}
          value={cobaltUrl}
          onChangeText={setCobaltUrl}
          placeholder="https://sosmed.domain-kusuma.com"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />

        <TextInput
          style={styles.input}
          value={cobaltKey}
          onChangeText={setCobaltKey}
          placeholder="API Key (opsional)"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />

        <Pressable style={styles.saveBtn} onPress={handleSaveCobalt}>
          <Ionicons
            name={savedNotice ? 'checkmark-outline' : 'save-outline'}
            size={17}
            color={COLORS.white}
          />
          <Text style={styles.saveBtnText}>
            {savedNotice ? 'Tersimpan' : 'Simpan Konfigurasi'}
          </Text>
        </Pressable>
      </View>

      <Pressable
        style={styles.aboutCard}
        onPress={() => Linking.openURL('https://github.com/localhost94/sosmed-saver')}
      >
        <Ionicons name="logo-github" size={22} color={COLORS.textPrimary} />
        <View style={styles.switchTextWrap}>
          <Text style={styles.rowLabel}>Sosmed Saver Open Source</Text>
          <Text style={styles.rowHint}>github.com/localhost94/sosmed-saver</Text>
        </View>
        <Ionicons name="open-outline" size={18} color={COLORS.textMuted} />
      </Pressable>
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
  heading: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  rowHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  qualityRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  qualityPill: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qualityPillActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  qualityPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  qualityPillTextActive: {
    color: COLORS.primary,
  },
  input: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    minHeight: 44,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    minHeight: 44,
    borderRadius: RADIUS.md,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.white,
  },
  aboutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
});
