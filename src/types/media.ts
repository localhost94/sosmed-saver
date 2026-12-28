export type SocialPlatform =
  | 'instagram'
  | 'tiktok'
  | 'twitter'
  | 'youtube'
  | 'facebook'
  | 'reddit'
  | 'pinterest'
  | 'direct'
  | 'unknown';

export type MediaType = 'video' | 'image' | 'audio';

export type VideoQualityPreference = 'max' | '1080' | '720' | '480';

export interface MediaItem {
  id: string;
  url: string;
  type: MediaType;
  label: string;
  extension: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  headers?: Record<string, string>;
}

export interface ResolvedMedia {
  platform: SocialPlatform;
  sourceUrl: string;
  title: string;
  author?: string;
  thumbnailUrl?: string;
  provider: string;
  items: MediaItem[];
}

export interface DownloadRecord {
  id: string;
  platform: SocialPlatform;
  title: string;
  author?: string;
  type: MediaType;
  localUri: string;
  thumbnailUrl?: string;
  sourceUrl: string;
  savedToGallery: boolean;
  sizeBytes?: number;
  createdAt: string;
}

export interface AppSettings {
  autoSaveToGallery: boolean;
  videoQuality: VideoQualityPreference;
  cobaltApiUrl: string;
  cobaltApiKey: string;
}

export interface OtaInfo {
  appVersion: string;
  runtimeVersion: string;
  channel: string;
  updateId: string | null;
  isEmbeddedLaunch: boolean;
  isEnabled: boolean;
  createdAt: string | null;
}

export interface GithubReleaseInfo {
  tagName: string;
  version: string;
  htmlUrl: string;
  apkDownloadUrl: string | null;
  hasNewerVersion: boolean;
}
