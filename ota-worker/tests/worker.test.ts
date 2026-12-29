import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.ts';

const ENV = {
  DEFAULT_GITHUB_OWNER: 'localhost94',
  OTA_BRANCH: 'ota-updates',
};

test('GET /healthz returns service info and multi-app URL pattern', async () => {
  const res = await worker.fetch(new Request('https://expo-ota-hub.example.workers.dev/healthz'), ENV);
  assert.equal(res.status, 200);
  const json = (await res.json()) as { status: string; service: string; defaultOwner: string };
  assert.equal(json.status, 'ok');
  assert.equal(json.service, 'expo-ota-hub');
  assert.equal(json.defaultOwner, 'localhost94');
});

test('GET /ota/sosmed-saver/manifest rejects missing expo-runtime-version', async () => {
  const res = await worker.fetch(
    new Request('https://expo-ota-hub.example.workers.dev/ota/sosmed-saver/manifest'),
    ENV
  );
  assert.equal(res.status, 400);
});

test('GET /ota/sosmed-saver/manifest returns Expo v1 multipart manifest from GitHub', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        id: '11111111-2222-4333-8444-555555555555',
        createdAt: '2026-12-29T14:00:00Z',
        runtimeVersion: '1.1.0',
        launchAsset: {
          hash: 'abc123',
          key: 'bundlekey',
          contentType: 'application/javascript',
          path: '_expo/static/js/android/index.hbc',
        },
        assets: [
          {
            hash: 'img123',
            key: 'imgkey',
            fileExtension: '.png',
            contentType: 'image/png',
            path: 'assets/logo.png',
          },
        ],
      }),
      { status: 200 }
    )) as typeof fetch;

  try {
    const req = new Request('https://expo-ota-hub.example.workers.dev/ota/sosmed-saver/manifest', {
      headers: {
        'expo-platform': 'android',
        'expo-runtime-version': '1.1.0',
      },
    });
    const res = await worker.fetch(req, ENV);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('expo-protocol-version'), '1');
    assert.equal(res.headers.get('expo-sfv-version'), '0');
    assert.match(res.headers.get('content-type') || '', /multipart\/mixed/);

    const body = await res.text();
    assert.match(body, /11111111-2222-4333-8444-555555555555/);
    assert.match(
      body,
      /https:\/\/expo-ota-hub\.example\.workers\.dev\/ota\/localhost94\/sosmed-saver\/assets\/1\.1\.0\/android\/_expo\/static\/js\/android\/index\.hbc/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
