import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import type { GithubReleaseInfo, OtaInfo } from '../types/media';

export function getOtaInfo(): OtaInfo {
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  return {
    appVersion,
    runtimeVersion: Updates.runtimeVersion ?? appVersion,
    channel: Updates.channel || 'production',
    updateId: Updates.updateId ?? null,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    isEnabled: Updates.isEnabled,
    createdAt: Updates.createdAt ? Updates.createdAt.toISOString() : null,
  };
}

export type OtaCheckResult =
  | { status: 'dev-mode'; message: string }
  | { status: 'up-to-date'; message: string }
  | { status: 'update-available'; message: string }
  | { status: 'error'; message: string };

export async function checkForOtaUpdate(): Promise<OtaCheckResult> {
  if (__DEV__ || !Updates.isEnabled) {
    return {
      status: 'dev-mode',
      message: 'Update OTA aktif pada build release/preview (bukan mode development).',
    };
  }

  try {
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) {
      return {
        status: 'update-available',
        message: 'Update OTA baru tersedia dan siap diunduh.',
      };
    }
    return {
      status: 'up-to-date',
      message: 'Aplikasi sudah menggunakan versi OTA terbaru.',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Gagal menghubungi server OTA.';
    return {
      status: 'error',
      message: `Gagal memeriksa update OTA: ${reason}`,
    };
  }
}

export async function downloadAndApplyOtaUpdate(): Promise<void> {
  if (__DEV__ || !Updates.isEnabled) {
    throw new Error('Update OTA hanya berjalan pada build produksi/preview.');
  }
  const fetchResult = await Updates.fetchUpdateAsync();
  if (fetchResult.isNew) {
    await Updates.reloadAsync();
  }
}

export function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const cleanB = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(cleanA.length, cleanB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const partA = cleanA[i] ?? 0;
    const partB = cleanB[i] ?? 0;
    if (partA > partB) return 1;
    if (partA < partB) return -1;
  }
  return 0;
}

export async function checkLatestGithubRelease(): Promise<GithubReleaseInfo | null> {
  const repo =
    (Constants.expoConfig?.extra as { githubRepo?: string } | undefined)?.githubRepo ??
    'localhost94/sosmed-saver';
  const currentVersion = Constants.expoConfig?.version ?? '1.0.0';

  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SosmedSaver/1.0',
    },
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GitHub API HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    tag_name?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const tagName = data.tag_name ?? `v${currentVersion}`;
  const version = tagName.replace(/^v/i, '');
  const apkAsset = data.assets?.find((asset) => asset.name?.toLowerCase().endsWith('.apk'));

  return {
    tagName,
    version,
    htmlUrl: data.html_url ?? `https://github.com/${repo}/releases`,
    apkDownloadUrl: apkAsset?.browser_download_url ?? null,
    hasNewerVersion: compareSemver(version, currentVersion) > 0,
  };
}
