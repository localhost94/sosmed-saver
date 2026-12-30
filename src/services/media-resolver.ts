import type {
  AppSettings,
  MediaItem,
  ResolvedMedia,
  SocialPlatform,
} from '../types/media';
import {
  detectDirectMediaType,
  detectPlatform,
  extractUrlFromInput,
} from './platform-detector';

const REQUEST_TIMEOUT_MS = 18000;

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function guessExtensionFromUrl(url: string, fallback: string): string {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (match) return match[1].toLowerCase();
  } catch {
    // ignore
  }
  return fallback;
}

function resolveDirectMedia(url: string): ResolvedMedia | null {
  const mediaType = detectDirectMediaType(url);
  if (!mediaType) return null;

  const fallbackExt = mediaType === 'video' ? 'mp4' : mediaType === 'audio' ? 'mp3' : 'jpg';
  const ext = guessExtensionFromUrl(url, fallbackExt);

  return {
    platform: 'direct',
    sourceUrl: url,
    title: `Media Langsung (.${ext})`,
    provider: 'direct',
    thumbnailUrl: mediaType === 'image' ? url : undefined,
    items: [
      {
        id: 'direct-0',
        url,
        type: mediaType,
        label:
          mediaType === 'video'
            ? `Video (${ext.toUpperCase()})`
            : mediaType === 'audio'
              ? `Audio (${ext.toUpperCase()})`
              : `Foto (${ext.toUpperCase()})`,
        extension: ext,
        thumbnailUrl: mediaType === 'image' ? url : undefined,
      },
    ],
  };
}

interface TikWmResponse {
  code?: number;
  msg?: string;
  data?: {
    id?: string;
    title?: string;
    cover?: string;
    origin_cover?: string;
    play?: string;
    hdplay?: string;
    wmplay?: string;
    music?: string;
    images?: string[];
    author?: {
      unique_id?: string;
      nickname?: string;
    };
  };
}

async function resolveTikTok(url: string): Promise<ResolvedMedia> {
  const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
  const response = await fetchWithTimeout(endpoint, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
    },
  });

  if (!response.ok) {
    throw new Error(`TikTok resolver HTTP ${response.status}`);
  }

  const json = (await response.json()) as TikWmResponse;
  if (json.code !== 0 || !json.data) {
    throw new Error(json.msg || 'Video atau foto TikTok tidak ditemukan.');
  }

  const data = json.data;
  const items: MediaItem[] = [];
  const cover = data.cover || data.origin_cover;

  if (Array.isArray(data.images) && data.images.length > 0) {
    data.images.forEach((imgUrl, index) => {
      items.push({
        id: `tiktok-img-${index}`,
        url: imgUrl,
        type: 'image',
        label: `Foto ${index + 1} / ${data.images!.length}`,
        extension: guessExtensionFromUrl(imgUrl, 'jpg'),
        thumbnailUrl: imgUrl,
      });
    });
  } else {
    if (data.hdplay) {
      items.push({
        id: 'tiktok-hd',
        url: data.hdplay,
        type: 'video',
        label: 'Video HD (Tanpa Watermark)',
        extension: 'mp4',
        thumbnailUrl: cover,
      });
    }
    if (data.play && data.play !== data.hdplay) {
      items.push({
        id: 'tiktok-sd',
        url: data.play,
        type: 'video',
        label: 'Video Standar (Tanpa Watermark)',
        extension: 'mp4',
        thumbnailUrl: cover,
      });
    }
  }

  if (data.music) {
    items.push({
      id: 'tiktok-audio',
      url: data.music,
      type: 'audio',
      label: 'Audio Saja (MP3)',
      extension: 'mp3',
      thumbnailUrl: cover,
    });
  }

  if (items.length === 0) {
    throw new Error('Tidak ada media yang bisa diunduh dari link TikTok ini.');
  }

  return {
    platform: 'tiktok',
    sourceUrl: url,
    title: data.title?.trim() || 'Video TikTok',
    author: data.author?.nickname || (data.author?.unique_id ? `@${data.author.unique_id}` : undefined),
    thumbnailUrl: cover,
    provider: 'tikwm',
    items,
  };
}

interface FxTwitterResponse {
  code?: number;
  message?: string;
  tweet?: {
    text?: string;
    author?: {
      name?: string;
      screen_name?: string;
    };
    media?: {
      all?: Array<{
        type?: 'photo' | 'video' | 'gif';
        url?: string;
        thumbnail_url?: string;
        width?: number;
        height?: number;
        variants?: Array<{
          bitrate?: number;
          content_type?: string;
          url?: string;
        }>;
      }>;
    };
  };
}

function parseTwitterStatusPath(url: string): { user: string; statusId: string } | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/([^/]+)\/status\/(\d+)/i);
    if (match) {
      return { user: match[1], statusId: match[2] };
    }
  } catch {
    // ignore
  }
  return null;
}

async function resolveTwitter(url: string): Promise<ResolvedMedia> {
  const parsed = parseTwitterStatusPath(url);
  if (!parsed) {
    throw new Error('Format link X/Twitter tidak valid. Pastikan link mengarah ke postingan (/status/...).');
  }

  const endpoint = `https://api.fxtwitter.com/${parsed.user}/status/${parsed.statusId}`;
  const response = await fetchWithTimeout(endpoint, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'SosmedSaver/1.0',
    },
  });

  if (!response.ok) {
    throw new Error(`X/Twitter resolver HTTP ${response.status}`);
  }

  const json = (await response.json()) as FxTwitterResponse;
  const tweet = json.tweet;
  const mediaList = tweet?.media?.all ?? [];

  if (!tweet || mediaList.length === 0) {
    throw new Error('Postingan X/Twitter ini tidak memiliki foto atau video publik.');
  }

  const items: MediaItem[] = [];
  mediaList.forEach((media, index) => {
    if (media.type === 'photo' && media.url) {
      items.push({
        id: `x-photo-${index}`,
        url: media.url,
        type: 'image',
        label: mediaList.length > 1 ? `Foto ${index + 1}` : 'Foto Kualitas Asli',
        extension: guessExtensionFromUrl(media.url, 'jpg'),
        thumbnailUrl: media.url,
        width: media.width,
        height: media.height,
      });
    } else if ((media.type === 'video' || media.type === 'gif') && media.url) {
      const mp4Variants = (media.variants ?? [])
        .filter((v) => v.content_type === 'video/mp4' && v.url)
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));

      const bestUrl = mp4Variants[0]?.url || media.url;
      items.push({
        id: `x-video-${index}`,
        url: bestUrl,
        type: 'video',
        label: media.type === 'gif' ? `GIF (MP4)` : `Video MP4${mediaList.length > 1 ? ` #${index + 1}` : ''}`,
        extension: 'mp4',
        thumbnailUrl: media.thumbnail_url,
        width: media.width,
        height: media.height,
      });
    }
  });

  if (items.length === 0) {
    throw new Error('Media tidak ditemukan pada postingan X/Twitter ini.');
  }

  return {
    platform: 'twitter',
    sourceUrl: url,
    title: tweet.text?.trim() || 'Postingan X / Twitter',
    author: tweet.author?.screen_name ? `@${tweet.author.screen_name}` : tweet.author?.name,
    thumbnailUrl: items[0].thumbnailUrl,
    provider: 'fxtwitter',
    items,
  };
}

async function resolveReddit(url: string): Promise<ResolvedMedia> {
  const cleanUrl = url.split('?')[0].replace(/\/$/, '');
  const jsonUrl = `${cleanUrl}.json`;

  const response = await fetchWithTimeout(jsonUrl, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'SosmedSaver/1.0 (Android)',
    },
  });

  if (!response.ok) {
    throw new Error(`Reddit resolver HTTP ${response.status}`);
  }

  const data = (await response.json()) as Array<{
    data?: {
      children?: Array<{
        data?: {
          title?: string;
          author?: string;
          thumbnail?: string;
          url_overridden_by_dest?: string;
          is_video?: boolean;
          secure_media?: {
            reddit_video?: {
              fallback_url?: string;
            };
          };
        };
      }>;
    };
  }>;

  const post = data?.[0]?.data?.children?.[0]?.data;
  if (!post) {
    throw new Error('Postingan Reddit tidak ditemukan.');
  }

  const items: MediaItem[] = [];
  const videoUrl = post.secure_media?.reddit_video?.fallback_url;
  const destUrl = post.url_overridden_by_dest;

  if (post.is_video && videoUrl) {
    items.push({
      id: 'reddit-video',
      url: videoUrl.replace(/&amp;/g, '&'),
      type: 'video',
      label: 'Video Reddit (MP4)',
      extension: 'mp4',
      thumbnailUrl: post.thumbnail?.startsWith('http') ? post.thumbnail : undefined,
    });
  } else if (destUrl && detectDirectMediaType(destUrl) === 'image') {
    items.push({
      id: 'reddit-image',
      url: destUrl,
      type: 'image',
      label: 'Foto Reddit',
      extension: guessExtensionFromUrl(destUrl, 'jpg'),
      thumbnailUrl: destUrl,
    });
  }

  if (items.length === 0) {
    throw new Error('Postingan Reddit ini tidak memiliki foto/video langsung.');
  }

  return {
    platform: 'reddit',
    sourceUrl: url,
    title: post.title || 'Postingan Reddit',
    author: post.author ? `u/${post.author}` : undefined,
    thumbnailUrl: items[0].thumbnailUrl,
    provider: 'reddit-json',
    items,
  };
}

function extractMetaTag(html: string, property: string): string | null {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const match = html.match(pattern);
  const raw = match?.[1] || match?.[2];
  return raw ? raw.replace(/&amp;/g, '&').replace(/&#x3D;/g, '=') : null;
}

function extractInstagramShortcode(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

interface IgMediaNode {
  __typename?: string;
  is_video?: boolean;
  video_url?: string;
  display_url?: string;
  dimensions?: { width?: number; height?: number };
  owner?: { username?: string };
  edge_media_to_caption?: {
    edges?: Array<{ node?: { text?: string } }>;
  };
  edge_sidecar_to_children?: {
    edges?: Array<{ node?: IgMediaNode }>;
  };
}

function isUnescapedQuote(str: string, index: number): boolean {
  if (str[index] !== '"') return false;
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && str[i] === '\\'; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 0;
}

function extractInstagramGqlMedia(html: string): IgMediaNode | null {
  const escapedMarker = '\\"gql_data\\"';
  const idx = html.indexOf(escapedMarker);
  if (idx !== -1) {
    let start = idx;
    while (start > 0 && !isUnescapedQuote(html, start)) {
      start -= 1;
    }
    let end = start + 1;
    while (end < html.length) {
      if (html[end] === '\\') {
        end += 2;
        continue;
      }
      if (html[end] === '"') break;
      end += 1;
    }
    if (start >= 0 && end < html.length && html[start] === '"' && html[end] === '"') {
      try {
        const unescaped = JSON.parse(html.slice(start, end + 1)) as string;
        const payload = JSON.parse(unescaped) as {
          gql_data?: { shortcode_media?: IgMediaNode };
        };
        if (payload?.gql_data?.shortcode_media) {
          return payload.gql_data.shortcode_media;
        }
      } catch {
        // fall through to regex fallback
      }
    }
  }
  return null;
}

async function resolveInstagramEmbed(url: string): Promise<ResolvedMedia> {
  const shortcode = extractInstagramShortcode(url);
  if (!shortcode) {
    throw new Error('Format link Instagram tidak dikenali. Gunakan link post atau reel publik.');
  }

  const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
  const response = await fetchWithTimeout(embedUrl, {
    headers: {
      // Non-browser User-Agent ensures Instagram serves SSR embed HTML containing gql_data
      'User-Agent': 'SosmedSaver/1.1',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!response.ok) {
    throw new Error(`Instagram embed HTTP ${response.status}`);
  }

  const html = await response.text();
  const items: MediaItem[] = [];
  const gqlMedia = extractInstagramGqlMedia(html);

  if (gqlMedia) {
    const sidecarEdges = gqlMedia.edge_sidecar_to_children?.edges ?? [];
    if (sidecarEdges.length > 0) {
      sidecarEdges.forEach((edge, index) => {
        const node = edge.node;
        if (!node) return;
        if (node.is_video && node.video_url) {
          items.push({
            id: `ig-slide-vid-${index}`,
            url: node.video_url,
            type: 'video',
            label: `Video ${index + 1} / ${sidecarEdges.length} (MP4)`,
            extension: 'mp4',
            thumbnailUrl: node.display_url,
            width: node.dimensions?.width,
            height: node.dimensions?.height,
          });
        } else if (node.display_url) {
          items.push({
            id: `ig-slide-img-${index}`,
            url: node.display_url,
            type: 'image',
            label: `Foto ${index + 1} / ${sidecarEdges.length}`,
            extension: guessExtensionFromUrl(node.display_url, 'jpg'),
            thumbnailUrl: node.display_url,
            width: node.dimensions?.width,
            height: node.dimensions?.height,
          });
        }
      });
    } else {
      if (gqlMedia.video_url) {
        items.push({
          id: 'ig-video',
          url: gqlMedia.video_url,
          type: 'video',
          label: 'Video / Reel Instagram (MP4)',
          extension: 'mp4',
          thumbnailUrl: gqlMedia.display_url,
          width: gqlMedia.dimensions?.width,
          height: gqlMedia.dimensions?.height,
        });
      }
      if (gqlMedia.display_url) {
        items.push({
          id: 'ig-image',
          url: gqlMedia.display_url,
          type: 'image',
          label: gqlMedia.video_url ? 'Cover / Thumbnail Foto' : 'Foto Instagram',
          extension: guessExtensionFromUrl(gqlMedia.display_url, 'jpg'),
          thumbnailUrl: gqlMedia.display_url,
          width: gqlMedia.dimensions?.width,
          height: gqlMedia.dimensions?.height,
        });
      }
    }

    if (items.length > 0) {
      const caption = gqlMedia.edge_media_to_caption?.edges?.[0]?.node?.text?.trim();
      const firstLine = caption ? caption.split('\n')[0].trim() : '';
      return {
        platform: 'instagram',
        sourceUrl: url,
        title: firstLine || `Postingan Instagram (${shortcode})`,
        author: gqlMedia.owner?.username ? `@${gqlMedia.owner.username}` : undefined,
        thumbnailUrl: gqlMedia.display_url || items[0].thumbnailUrl,
        provider: 'instagram-embed',
        items,
      };
    }
  }

  // Fallback regex for raw or escaped video_url / display_url / OG meta tags
  const unescapeJsonUrl = (value: string) =>
    value
      .replace(/\\u0026/g, '&')
      .replace(/\\u0025/g, '%')
      .replace(/\\\\\//g, '/')
      .replace(/\\\//g, '/');

  const videoMatch =
    html.match(/\\"video_url\\":\\"([^\\"]+)\\"/) || html.match(/"video_url":"([^"]+)"/);
  const displayMatch =
    html.match(/\\"display_url\\":\\"([^\\"]+)\\"/) || html.match(/"display_url":"([^"]+)"/);
  const ogVideo = extractMetaTag(html, 'og:video');
  const ogImage = extractMetaTag(html, 'og:image');
  const ogTitle = extractMetaTag(html, 'og:title');

  const videoUrl = videoMatch?.[1] ? unescapeJsonUrl(videoMatch[1]) : ogVideo;
  const imageUrl = displayMatch?.[1] ? unescapeJsonUrl(displayMatch[1]) : ogImage;

  if (videoUrl) {
    items.push({
      id: 'ig-video',
      url: videoUrl,
      type: 'video',
      label: 'Video / Reel Instagram (MP4)',
      extension: 'mp4',
      thumbnailUrl: imageUrl || undefined,
    });
  }
  if (imageUrl) {
    items.push({
      id: 'ig-image',
      url: imageUrl,
      type: 'image',
      label: videoUrl ? 'Cover / Thumbnail Foto' : 'Foto Instagram',
      extension: guessExtensionFromUrl(imageUrl, 'jpg'),
      thumbnailUrl: imageUrl,
    });
  }

  if (items.length === 0) {
    throw new Error(
      'Postingan Instagram ini bersifat privat atau dibatasi. Pastikan akun bersifat publik atau gunakan Server Extractor di Pengaturan.'
    );
  }

  return {
    platform: 'instagram',
    sourceUrl: url,
    title: ogTitle || `Postingan Instagram (${shortcode})`,
    thumbnailUrl: imageUrl || undefined,
    provider: 'instagram-embed',
    items,
  };
}

async function resolveFacebook(url: string): Promise<ResolvedMedia> {
  const response = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
      },
    },
    22000
  );

  if (!response.ok) {
    throw new Error(`Facebook HTTP ${response.status}`);
  }

  const html = await response.text();
  const unescapeFbUrl = (value: string) =>
    value
      .replace(/\\u0025/g, '%')
      .replace(/\\u0026/g, '&')
      .replace(/\\\\\//g, '/')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&');

  const hdMatch =
    html.match(/"browser_native_hd_url":"([^"]+)"/) ||
    html.match(/"playable_url_quality_hd":"([^"]+)"/);
  const sdMatch =
    html.match(/"browser_native_sd_url":"([^"]+)"/) ||
    html.match(/"playable_url":"([^"]+)"/);
  const thumbMatch = html.match(/"preferred_thumbnail":\{"image":\{"uri":"([^"]+)"/);

  const ogVideo = extractMetaTag(html, 'og:video');
  const ogImage = extractMetaTag(html, 'og:image');
  const ogTitle = extractMetaTag(html, 'og:title');
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);

  const hdUrl = hdMatch?.[1] ? unescapeFbUrl(hdMatch[1]) : null;
  const sdUrl = sdMatch?.[1] ? unescapeFbUrl(sdMatch[1]) : ogVideo;
  const thumbnailUrl = thumbMatch?.[1]
    ? unescapeFbUrl(thumbMatch[1])
    : ogImage || undefined;

  const items: MediaItem[] = [];
  if (hdUrl) {
    items.push({
      id: 'fb-hd',
      url: hdUrl,
      type: 'video',
      label: 'Video Facebook HD (MP4)',
      extension: 'mp4',
      thumbnailUrl,
    });
  }
  if (sdUrl && sdUrl !== hdUrl) {
    items.push({
      id: 'fb-sd',
      url: sdUrl,
      type: 'video',
      label: hdUrl ? 'Video Facebook SD (MP4)' : 'Video Facebook (MP4)',
      extension: 'mp4',
      thumbnailUrl,
    });
  }
  if (items.length === 0 && ogImage) {
    items.push({
      id: 'fb-image',
      url: ogImage,
      type: 'image',
      label: 'Foto Facebook',
      extension: guessExtensionFromUrl(ogImage, 'jpg'),
      thumbnailUrl: ogImage,
    });
  }

  if (items.length === 0) {
    throw new Error(
      'Video atau foto Facebook tidak ditemukan. Pastikan postingan/reel bersifat publik.'
    );
  }

  const rawTitle =
    (ogTitle && ogTitle !== 'Facebook' ? ogTitle : null) ||
    (titleMatch?.[1] && titleMatch[1] !== 'Facebook' ? titleMatch[1] : null) ||
    'Video / Reel Facebook';

  return {
    platform: 'facebook',
    sourceUrl: url,
    title: rawTitle,
    thumbnailUrl,
    provider: 'facebook-web',
    items,
  };
}

interface CobaltResponse {
  status?: 'tunnel' | 'redirect' | 'picker' | 'error';
  url?: string;
  filename?: string;
  audio?: string;
  picker?: Array<{
    type?: 'photo' | 'video' | 'gif';
    url?: string;
    thumb?: string;
  }>;
  error?: {
    code?: string;
  };
}

async function resolveWithCobalt(
  url: string,
  platform: SocialPlatform,
  settings: AppSettings
): Promise<ResolvedMedia> {
  const baseUrl = settings.cobaltApiUrl.trim().replace(/\/$/, '');
  if (!baseUrl) {
    throw new Error(
      'Cobalt API belum dikonfigurasi. Atur URL instance Cobalt di menu Pengaturan untuk mendukung platform ini.'
    );
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (settings.cobaltApiKey.trim()) {
    headers.Authorization = `Api-Key ${settings.cobaltApiKey.trim()}`;
  }

  const response = await fetchWithTimeout(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      url,
      videoQuality: settings.videoQuality,
      downloadMode: 'auto',
      filenameStyle: 'basic',
    }),
  });

  if (!response.ok) {
    throw new Error(`Cobalt API HTTP ${response.status}`);
  }

  const json = (await response.json()) as CobaltResponse;
  if (json.status === 'error') {
    throw new Error(`Cobalt API error: ${json.error?.code || 'unknown'}`);
  }

  const items: MediaItem[] = [];

  if (json.status === 'picker' && Array.isArray(json.picker)) {
    json.picker.forEach((entry, index) => {
      if (!entry.url) return;
      const isVideo = entry.type === 'video' || entry.type === 'gif';
      items.push({
        id: `cobalt-picker-${index}`,
        url: entry.url,
        type: isVideo ? 'video' : 'image',
        label: isVideo ? `Video ${index + 1}` : `Foto ${index + 1}`,
        extension: isVideo ? 'mp4' : guessExtensionFromUrl(entry.url, 'jpg'),
        thumbnailUrl: entry.thumb || (!isVideo ? entry.url : undefined),
      });
    });
    if (json.audio) {
      items.push({
        id: 'cobalt-audio',
        url: json.audio,
        type: 'audio',
        label: 'Audio Saja',
        extension: 'mp3',
      });
    }
  } else if ((json.status === 'tunnel' || json.status === 'redirect') && json.url) {
    const ext = json.filename
      ? guessExtensionFromUrl(`https://x/${json.filename}`, 'mp4')
      : guessExtensionFromUrl(json.url, 'mp4');
    const isImage = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext);
    const isAudio = ['mp3', 'm4a', 'ogg', 'wav'].includes(ext);
    items.push({
      id: 'cobalt-main',
      url: json.url,
      type: isImage ? 'image' : isAudio ? 'audio' : 'video',
      label: isImage
        ? `Foto (${ext.toUpperCase()})`
        : isAudio
          ? `Audio (${ext.toUpperCase()})`
          : `Video (${settings.videoQuality === 'max' ? 'Kualitas Terbaik' : `${settings.videoQuality}p`})`,
      extension: ext,
      thumbnailUrl: isImage ? json.url : undefined,
    });
  }

  if (items.length === 0) {
    throw new Error('Cobalt API tidak mengembalikan media yang bisa diunduh.');
  }

  return {
    platform,
    sourceUrl: url,
    title: json.filename || `Media ${platform.toUpperCase()}`,
    thumbnailUrl: items[0].thumbnailUrl,
    provider: 'cobalt',
    items,
  };
}

/**
 * Resolves a social media or direct URL into downloadable media items.
 * Uses platform-native public resolvers first, falling back to a configured Cobalt instance.
 */
export async function resolveMediaUrl(
  rawInput: string,
  settings: AppSettings
): Promise<ResolvedMedia> {
  const url = extractUrlFromInput(rawInput);
  if (!url) {
    throw new Error('Masukkan tautan (URL) yang valid terlebih dahulu.');
  }

  const platform = detectPlatform(url);

  // 1. Direct media files always work offline from external resolvers
  const direct = resolveDirectMedia(url);
  if (direct) {
    return direct;
  }

  // 2. Platform-specific resolvers with Cobalt fallback
  const hasCobalt = settings.cobaltApiUrl.trim().length > 0;

  if (platform === 'tiktok') {
    try {
      return await resolveTikTok(url);
    } catch (err) {
      if (hasCobalt) {
        return await resolveWithCobalt(url, platform, settings);
      }
      throw err;
    }
  }

  if (platform === 'twitter') {
    try {
      return await resolveTwitter(url);
    } catch (err) {
      if (hasCobalt) {
        return await resolveWithCobalt(url, platform, settings);
      }
      throw err;
    }
  }

  if (platform === 'reddit') {
    try {
      return await resolveReddit(url);
    } catch (err) {
      if (hasCobalt) {
        return await resolveWithCobalt(url, platform, settings);
      }
      throw err;
    }
  }

  if (platform === 'instagram') {
    if (hasCobalt) {
      try {
        return await resolveWithCobalt(url, platform, settings);
      } catch {
        return await resolveInstagramEmbed(url);
      }
    }
    return await resolveInstagramEmbed(url);
  }

  if (platform === 'facebook') {
    try {
      return await resolveFacebook(url);
    } catch (err) {
      if (hasCobalt) {
        return await resolveWithCobalt(url, platform, settings);
      }
      throw err;
    }
  }

  // 3. YouTube, Pinterest, and others via Cobalt API
  if (hasCobalt) {
    return await resolveWithCobalt(url, platform, settings);
  }

  throw new Error(
    `Platform ${platform === 'unknown' ? 'ini' : platform.toUpperCase()} membutuhkan Cobalt API. Buka menu Pengaturan dan masukkan URL Cobalt API untuk mengunduh dari Instagram, YouTube, Facebook, dan lainnya.`
  );
}
