import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';

const LOGO_ASSET = require('../../assets/splash-icon.png');

export function SplashOverlay() {
  const [visible, setVisible] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: 1,
      friction: 7,
      tension: 60,
      useNativeDriver: true,
    }).start();

    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }).start(() => setVisible(false));
    }, 950);

    return () => clearTimeout(timer);
  }, [opacity, scale]);

  if (!visible) return null;

  const version = Constants.expoConfig?.version ?? '1.1.0';

  return (
    <Animated.View style={[styles.overlay, { opacity }]} pointerEvents="none">
      <Animated.View style={[styles.center, { transform: [{ scale }] }]}>
        <Image source={LOGO_ASSET} style={styles.logo} resizeMode="contain" />
        <Text style={styles.title}>Sosmed Saver</Text>
        <Text style={styles.tagline}>Simpan foto & video sosmed sekali tempel</Text>
      </Animated.View>
      <View style={styles.footer}>
        <Text style={styles.version}>v{version}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 999,
  },
  center: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 32,
  },
  logo: {
    width: 112,
    height: 112,
    marginBottom: 6,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: -0.4,
  },
  tagline: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
  },
  footer: {
    position: 'absolute',
    bottom: 36,
  },
  version: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    letterSpacing: 0.5,
  },
});
