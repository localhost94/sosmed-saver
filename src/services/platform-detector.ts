import type { SocialPlatform } from '../types/media';

const URL_REGEX = /https?:\/\/[^\s"'<>()]+/i;

const DIRECT_VIDEO_EXT = /\.(mp4|mov|m4v|webm)(\?.*)?$/i;
const DIRECT_IMAGE_EXT = /\.(jpg|jpeg|png|webp|gif|heic)(\?.*)?$/i;
const DIRECT_AUDIO_EXT = /\.(mp3|m4a|ogg|wav|aac)(\?.*)?$/i;

export interface PlatformMeta {
  id: SocialPlatform;
  label: string;
  color: string;
  icon: string;
}

export const PLATFORM_META: Record<SocialPlatform, PlatformMeta> = {
  instagram: {
    id: 'instagram',
    label: 'Instagram',
    color: '#E1306C',
    icon: 'logo-instagram',
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    color: '#111827',
    icon: 'logo-tiktok',
  },
  twitter: {
    id: 'twitter',
    label: 'X / Twitter',
    color: '#0F172A',
    icon: 'logo-twitter',
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    color: '#DC2626',
    icon: 'logo-youtube',
  },
  facebook: {
    id: 'facebook',
    label: 'Facebook',
    color: '#1877F2',
    icon: 'logo-facebook',
  },
  reddit: {
    id: 'reddit',
    label: 'Reddit',
    color: '#FF4500',
    icon: 'logo-reddit',
  },
  pinterest: {
    id: 'pinterest',
    label: 'Pinterest',
    color: '#BD081C',
    icon: 'logo-pinterest',
  },
  direct: {
    id: 'direct',
    label: 'Link Langsung',
    color: '#059669',
    icon: 'link-outline',
  },
  unknown: {
    id: 'unknown',
    label: 'Link Lain',
    color: '#64748B',
    icon: 'globe-outline',
  },
};

/**
 * Extracts the first HTTP(S) URL from raw input (handles share sheets that include captions).
 */
export function extractUrlFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = trimmed.match(URL_REGEX);
  if (match) {
    return match[0].replace(/[.,;!?)]+$/, '');
  }

  // Handle bare domain pasted without scheme
  if (/^[a-z0-9.-]+\.[a-z]{2,}\/\S+/i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return null;
}

export function detectDirectMediaType(url: string): 'video' | 'image' | 'audio' | null {
  if (DIRECT_VIDEO_EXT.test(url)) return 'video';
  if (DIRECT_IMAGE_EXT.test(url)) return 'image';
  if (DIRECT_AUDIO_EXT.test(url)) return 'audio';
  return null;
}

export function detectPlatform(url: string): SocialPlatform {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return 'unknown';
  }

  if (hostname === 'instagram.com' || hostname.endsWith('.instagram.com') || hostname === 'instagr.am') {
    return 'instagram';
  }
  if (
    hostname === 'tiktok.com' ||
    hostname.endsWith('.tiktok.com') ||
    hostname === 'vt.tiktok.com' ||
    hostname === 'vm.tiktok.com'
  ) {
    return 'tiktok';
  }
  if (
    hostname === 'x.com' ||
    hostname === 'twitter.com' ||
    hostname === 'mobile.twitter.com' ||
    hostname === 'fxtwitter.com' ||
    hostname === 'vxtwitter.com' ||
    hostname === 't.co'
  ) {
    return 'twitter';
  }
  if (hostname === 'youtube.com' || hostname.endsWith('.youtube.com') || hostname === 'youtu.be') {
    return 'youtube';
  }
  if (
    hostname === 'facebook.com' ||
    hostname.endsWith('.facebook.com') ||
    hostname === 'fb.watch' ||
    hostname === 'fb.com'
  ) {
    return 'facebook';
  }
  if (hostname === 'reddit.com' || hostname.endsWith('.reddit.com') || hostname === 'redd.it') {
    return 'reddit';
  }
  if (hostname === 'pinterest.com' || hostname.endsWith('.pinterest.com') || hostname === 'pin.it') {
    return 'pinterest';
  }
  if (detectDirectMediaType(url)) {
    return 'direct';
  }

  return 'unknown';
}
