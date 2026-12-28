import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectDirectMediaType,
  detectPlatform,
  extractUrlFromInput,
} from '../src/services/platform-detector.ts';
import { resolveMediaUrl } from '../src/services/media-resolver.ts';
import type { AppSettings } from '../src/types/media.ts';

const DEFAULT_SETTINGS: AppSettings = {
  autoSaveToGallery: true,
  videoQuality: '1080',
  cobaltApiUrl: '',
  cobaltApiKey: '',
};

test('extractUrlFromInput extracts URL from share sheet caption text', () => {
  const input = 'Lihat video lucu ini! https://vt.tiktok.com/ZSY123456/ #fyp';
  assert.equal(extractUrlFromInput(input), 'https://vt.tiktok.com/ZSY123456/');
});

test('extractUrlFromInput adds https for bare domain URLs', () => {
  assert.equal(
    extractUrlFromInput('instagram.com/reel/Cx12345/'),
    'https://instagram.com/reel/Cx12345/'
  );
});

test('extractUrlFromInput returns null for empty or non-URL text', () => {
  assert.equal(extractUrlFromInput('   '), null);
  assert.equal(extractUrlFromInput('halo dunia'), null);
});

test('detectPlatform recognizes major social platforms and direct links', () => {
  assert.equal(detectPlatform('https://www.instagram.com/reel/ABC123/'), 'instagram');
  assert.equal(detectPlatform('https://vt.tiktok.com/ZSY123/'), 'tiktok');
  assert.equal(detectPlatform('https://x.com/user/status/123456789'), 'twitter');
  assert.equal(detectPlatform('https://youtu.be/dQw4w9WgXcQ'), 'youtube');
  assert.equal(detectPlatform('https://fb.watch/abc123/'), 'facebook');
  assert.equal(detectPlatform('https://www.reddit.com/r/cats/comments/abc/cat/'), 'reddit');
  assert.equal(detectPlatform('https://pin.it/123abc'), 'pinterest');
  assert.equal(detectPlatform('https://cdn.example.com/clip.mp4?token=1'), 'direct');
  assert.equal(detectPlatform('https://example.com/article'), 'unknown');
});

test('detectDirectMediaType distinguishes video, image, and audio extensions', () => {
  assert.equal(detectDirectMediaType('https://cdn.site/video.mp4'), 'video');
  assert.equal(detectDirectMediaType('https://cdn.site/photo.webp?w=800'), 'image');
  assert.equal(detectDirectMediaType('https://cdn.site/track.mp3'), 'audio');
  assert.equal(detectDirectMediaType('https://cdn.site/page.html'), null);
});

test('resolveMediaUrl resolves direct media URLs without network calls', async () => {
  const resolved = await resolveMediaUrl(
    'https://cdn.example.com/sample-video.mp4',
    DEFAULT_SETTINGS
  );
  assert.equal(resolved.platform, 'direct');
  assert.equal(resolved.provider, 'direct');
  assert.equal(resolved.items.length, 1);
  assert.equal(resolved.items[0].type, 'video');
  assert.equal(resolved.items[0].extension, 'mp4');
});

test('resolveMediaUrl rejects invalid input with helpful Indonesian message', async () => {
  await assert.rejects(
    () => resolveMediaUrl('bukan url', DEFAULT_SETTINGS),
    /Masukkan tautan/i
  );
});

test('resolveMediaUrl suggests Cobalt API for YouTube when Cobalt is unconfigured', async () => {
  await assert.rejects(
    () => resolveMediaUrl('https://youtu.be/dQw4w9WgXcQ', DEFAULT_SETTINGS),
    /Cobalt API/i
  );
});
