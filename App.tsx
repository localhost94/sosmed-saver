import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SplashOverlay } from './src/components/splash-overlay';
import { HistoryScreen } from './src/screens/history-screen';
import { HomeScreen } from './src/screens/home-screen';
import { SettingsScreen } from './src/screens/settings-screen';
import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
} from './src/services/ota-updater';
import {
  addHistoryRecord,
  clearHistoryRecords,
  DEFAULT_SETTINGS,
  loadHistory,
  loadSettings,
  removeHistoryRecord,
  saveSettings,
} from './src/services/storage';
import type { AppSettings, DownloadRecord } from './src/types/media';
import { COLORS, SPACING } from './src/theme/tokens';

type TabKey = 'home' | 'history' | 'settings';

function MainApp() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<DownloadRecord[]>([]);
  const [otaAvailable, setOtaAvailable] = useState(false);

  useEffect(() => {
    loadSettings().then(setSettings).catch(() => {});
    loadHistory().then(setHistory).catch(() => {});

    // Silent background OTA check on launch in release builds
    checkForOtaUpdate()
      .then((res) => {
        if (res.status === 'update-available') {
          setOtaAvailable(true);
        }
      })
      .catch(() => {});
  }, []);

  const handleDownloadComplete = async (record: DownloadRecord) => {
    const next = await addHistoryRecord(record);
    setHistory(next);
  };

  const handleDeleteRecord = async (id: string) => {
    const next = await removeHistoryRecord(id);
    setHistory(next);
  };

  const handleClearHistory = async () => {
    await clearHistoryRecords();
    setHistory([]);
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar style="dark" />

      {otaAvailable ? (
        <Pressable
          style={styles.otaBanner}
          onPress={() => {
            downloadAndApplyOtaUpdate().catch(() => setActiveTab('settings'));
          }}
        >
          <Ionicons name="cloud-download" size={16} color={COLORS.white} />
          <Text style={styles.otaBannerText}>
            Update OTA tersedia — ketuk untuk memperbarui sekarang
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.body}>
        {activeTab === 'home' ? (
          <HomeScreen
            settings={settings}
            onDownloadComplete={handleDownloadComplete}
            onOpenSettings={() => setActiveTab('settings')}
          />
        ) : activeTab === 'history' ? (
          <HistoryScreen
            records={history}
            onDeleteRecord={handleDeleteRecord}
            onClearAll={handleClearHistory}
          />
        ) : (
          <SettingsScreen
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        <TabButton
          icon={activeTab === 'home' ? 'download' : 'download-outline'}
          label="Unduh"
          active={activeTab === 'home'}
          onPress={() => setActiveTab('home')}
        />
        <TabButton
          icon={activeTab === 'history' ? 'time' : 'time-outline'}
          label={history.length > 0 ? `Riwayat (${history.length})` : 'Riwayat'}
          active={activeTab === 'history'}
          onPress={() => setActiveTab('history')}
        />
        <TabButton
          icon={activeTab === 'settings' ? 'settings' : 'settings-outline'}
          label="Pengaturan"
          active={activeTab === 'settings'}
          badge={otaAvailable}
          onPress={() => setActiveTab('settings')}
        />
      </View>
      <SplashOverlay />
    </View>
  );
}

interface TabButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  badge?: boolean;
  onPress: () => void;
}

function TabButton({ icon, label, active, badge, onPress }: TabButtonProps) {
  return (
    <Pressable style={styles.tabBtn} onPress={onPress} accessibilityRole="tab">
      <View>
        <Ionicons
          name={icon}
          size={22}
          color={active ? COLORS.primary : COLORS.textMuted}
        />
        {badge ? <View style={styles.dot} /> : null}
      </View>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Pressable>
  );
}

export default function App() {
  return <MainApp />;
}

const TOP_INSET =
  Platform.OS === 'android'
    ? Math.max(RNStatusBar.currentHeight || 0, 44)
    : 48;
const BOTTOM_INSET = Platform.OS === 'android' ? 48 : 24;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: TOP_INSET,
  },
  otaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
  },
  otaBannerText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '600',
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    paddingBottom: BOTTOM_INSET,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 48,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  tabLabelActive: {
    color: COLORS.primary,
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.danger,
  },
});
