import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PLATFORM_META } from '../services/platform-detector';
import type { SocialPlatform } from '../types/media';
import { RADIUS, SPACING } from '../theme/tokens';

interface PlatformBadgeProps {
  platform: SocialPlatform;
  compact?: boolean;
}

export function PlatformBadge({ platform, compact = false }: PlatformBadgeProps) {
  const meta = PLATFORM_META[platform];
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: `${meta.color}14`, borderColor: `${meta.color}33` },
        compact && styles.compact,
      ]}
    >
      <Ionicons
        name={meta.icon as keyof typeof Ionicons.glyphMap}
        size={compact ? 12 : 14}
        color={meta.color}
      />
      <Text style={[styles.label, { color: meta.color }, compact && styles.compactLabel]}>
        {meta.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  compact: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  compactLabel: {
    fontSize: 11,
  },
});
