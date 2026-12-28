import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppSettings, DownloadRecord } from '../types/media';

const HISTORY_KEY = '@sosmed_saver/history_v1';
const SETTINGS_KEY = '@sosmed_saver/settings_v1';
const MAX_HISTORY_ITEMS = 50;

export const DEFAULT_SETTINGS: AppSettings = {
  autoSaveToGallery: true,
  videoQuality: '1080',
  cobaltApiUrl: '',
  cobaltApiKey: '',
};

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadHistory(): Promise<DownloadRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DownloadRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addHistoryRecord(record: DownloadRecord): Promise<DownloadRecord[]> {
  const current = await loadHistory();
  const next = [record, ...current.filter((item) => item.id !== record.id)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function removeHistoryRecord(id: string): Promise<DownloadRecord[]> {
  const current = await loadHistory();
  const next = current.filter((item) => item.id !== id);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function clearHistoryRecords(): Promise<void> {
  await AsyncStorage.removeItem(HISTORY_KEY);
}
