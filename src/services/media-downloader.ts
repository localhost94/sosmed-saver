import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import type { MediaItem } from '../types/media';

const DOWNLOAD_FOLDER = 'sosmed-downloads';
const GALLERY_ALBUM = 'Sosmed Saver';

export interface DownloadProgressInfo {
  bytesWritten: number;
  totalBytes: number;
  progress: number; // 0..1, or -1 if indeterminate
}

export interface DownloadResult {
  localUri: string;
  savedToGallery: boolean;
  sizeBytes?: number;
}

function sanitizeFilename(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function getDownloadsDirectory(): Directory {
  const dir = new Directory(Paths.document, DOWNLOAD_FOLDER);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export async function downloadMediaItem(
  item: MediaItem,
  title: string,
  options: {
    saveToGallery: boolean;
    onProgress?: (info: DownloadProgressInfo) => void;
    onTaskCreated?: (task: DownloadTask) => void;
  }
): Promise<DownloadResult> {
  const dir = getDownloadsDirectory();
  const baseName = sanitizeFilename(title) || 'media';
  const uniqueSuffix = Date.now().toString(36);
  const ext = item.extension || (item.type === 'video' ? 'mp4' : item.type === 'audio' ? 'mp3' : 'jpg');
  const destinationFile = new File(dir, `${baseName}-${uniqueSuffix}.${ext}`);

  const task = new DownloadTask(item.url, destinationFile, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
      ...(item.headers ?? {}),
    },
    onProgress: (data) => {
      const progress =
        data.totalBytes > 0 ? Math.min(1, data.bytesWritten / data.totalBytes) : -1;
      options.onProgress?.({
        bytesWritten: data.bytesWritten,
        totalBytes: data.totalBytes,
        progress,
      });
    },
  });

  options.onTaskCreated?.(task);
  const downloadedFile = await task.downloadAsync();
  if (!downloadedFile) {
    throw new Error('Unduhan dibatalkan.');
  }

  let savedToGallery = false;
  if (options.saveToGallery && item.type !== 'audio') {
    const permission = await MediaLibrary.requestPermissionsAsync();
    if (permission.granted) {
      try {
        const asset = await MediaLibrary.createAssetAsync(downloadedFile.uri);
        const existingAlbum = await MediaLibrary.getAlbumAsync(GALLERY_ALBUM);
        if (existingAlbum) {
          await MediaLibrary.addAssetsToAlbumAsync([asset], existingAlbum, false);
        } else {
          await MediaLibrary.createAlbumAsync(GALLERY_ALBUM, asset, false);
        }
        savedToGallery = true;
      } catch {
        // Fallback: save directly to default library if album creation fails on scoped storage
        try {
          await MediaLibrary.saveToLibraryAsync(downloadedFile.uri);
          savedToGallery = true;
        } catch {
          savedToGallery = false;
        }
      }
    }
  }

  const sizeBytes = downloadedFile.exists ? downloadedFile.size : undefined;

  return {
    localUri: downloadedFile.uri,
    savedToGallery,
    sizeBytes,
  };
}

export async function shareLocalFile(localUri: string): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Fitur bagikan tidak tersedia di perangkat ini.');
  }
  await Sharing.shareAsync(localUri);
}

export function deleteLocalFile(localUri: string): void {
  try {
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // ignore missing/locked file
  }
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}
