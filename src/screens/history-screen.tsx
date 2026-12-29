import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HistoryDetailModal } from '../components/history-detail-modal';
import { HistoryItem } from '../components/history-item';
import { deleteLocalFile, shareLocalFile } from '../services/media-downloader';
import type { DownloadRecord } from '../types/media';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

interface HistoryScreenProps {
  records: DownloadRecord[];
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
}

export function HistoryScreen({
  records,
  onDeleteRecord,
  onClearAll,
}: HistoryScreenProps) {
  const [selectedRecord, setSelectedRecord] = useState<DownloadRecord | null>(null);
  const handleShare = async (record: DownloadRecord) => {
    try {
      await shareLocalFile(record.localUri);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File tidak ditemukan.';
      Alert.alert('Gagal Membagikan', msg);
    }
  };

  const handleDelete = (record: DownloadRecord) => {
    Alert.alert('Hapus Riwayat', 'Hapus item ini dari riwayat dan penyimpanan aplikasi?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => {
          deleteLocalFile(record.localUri);
          onDeleteRecord(record.id);
        },
      },
    ]);
  };

  const handleClearAll = () => {
    if (records.length === 0) return;
    Alert.alert('Bersihkan Semua', 'Hapus semua riwayat unduhan?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus Semua',
        style: 'destructive',
        onPress: () => {
          records.forEach((r) => deleteLocalFile(r.localUri));
          onClearAll();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Riwayat Unduhan</Text>
          <Text style={styles.subheading}>{records.length} file tersimpan</Text>
        </View>
        {records.length > 0 ? (
          <Pressable style={styles.clearBtn} onPress={handleClearAll}>
            <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
            <Text style={styles.clearText}>Bersihkan</Text>
          </Pressable>
        ) : null}
      </View>

      {records.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name="folder-open-outline" size={32} color={COLORS.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>Belum ada unduhan</Text>
          <Text style={styles.emptyDesc}>
            Foto dan video yang kamu unduh akan muncul di sini agar mudah dibagikan ulang.
          </Text>
        </View>
      ) : (
        <FlatList
          data={records}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <HistoryItem
              record={item}
              onPress={setSelectedRecord}
              onShare={handleShare}
              onDelete={handleDelete}
            />
          )}
        />
      )}

      <HistoryDetailModal
        record={selectedRecord}
        onClose={() => setSelectedRecord(null)}
        onShare={handleShare}
        onDelete={handleDelete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  subheading: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.md,
    minHeight: 36,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.dangerSoft,
  },
  clearText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.danger,
  },
  listContent: {
    padding: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    gap: SPACING.sm,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  emptyDesc: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
});
