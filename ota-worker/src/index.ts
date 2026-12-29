export interface Env {
  DEFAULT_GITHUB_OWNER: string;
  OTA_BRANCH: string;
  GITHUB_TOKEN?: string;
}

interface StoredAsset {
  hash: string;
  key: string;
  fileExtension?: string;
  contentType: string;
  path: string;
}

interface StoredManifest {
  id: string;
  createdAt: string;
  runtimeVersion: string;
  launchAsset: StoredAsset;
  assets: StoredAsset[];
  metadata?: Record<string, unknown>;
  extra?: Record<string, unknown>;
}

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;

function isSafeSegment(value: string): boolean {
  return Boolean(value) && value !== '.' && value !== '..' && SAFE_SEGMENT.test(value);
}

function contentTypeFromPath(assetPath: string): string {
  const ext = assetPath.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'js':
    case 'hbc':
    case 'bundle':
      return 'application/javascript';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'svg':
      return 'image/svg+xml';
    case 'ttf':
      return 'font/ttf';
    case 'otf':
      return 'font/otf';
    case 'woff2':
      return 'font/woff2';
    case 'json':
      return 'application/json';
    default:
      return 'application/octet-stream';
  }
}

function buildMultipartResponse(parts: Array<{ name: string; body: string }>): Response {
  const boundary = 'expo-ota-boundary-' + crypto.randomUUID().replace(/-/g, '');
  const chunks: string[] = [];

  for (const part of parts) {
    chunks.push(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${part.name}"\r\n` +
        `Content-Type: application/json; charset=utf-8\r\n\r\n` +
        `${part.body}\r\n`
    );
  }
  chunks.push(`--${boundary}--\r\n`);

  return new Response(chunks.join(''), {
    status: 200,
    headers: {
      'Content-Type': `multipart/mixed; boundary=${boundary}`,
      'expo-protocol-version': '1',
      'expo-sfv-version': '0',
      'cache-control': 'private, max-age=0',
    },
  });
}

function noUpdateResponse(): Response {
  return buildMultipartResponse([
    {
      name: 'directive',
      body: JSON.stringify({ type: 'noUpdateAvailable' }),
    },
  ]);
}

function githubHeaders(env: Env): HeadersInit {
  const headers: Record<string, string> = {
    'User-Agent': 'expo-ota-hub-worker/1.0',
  };
  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }
  return headers;
}

function parseRoute(pathname: string, defaultOwner: string): {
  kind: 'health' | 'manifest' | 'asset' | 'status' | 'unknown';
  owner?: string;
  repo?: string;
  runtimeVersion?: string;
  platform?: string;
  assetPath?: string;
} {
  if (pathname === '/' || pathname === '/healthz') {
    return { kind: 'health' };
  }

  const segments = pathname.split('/').filter(Boolean);
  if (segments[0] !== 'ota') {
    return { kind: 'unknown' };
  }

  // /ota/:repo/manifest  OR  /ota/:owner/:repo/manifest
  if (segments.length === 3 && segments[2] === 'manifest') {
    return { kind: 'manifest', owner: defaultOwner, repo: segments[1] };
  }
  if (segments.length === 4 && segments[3] === 'manifest') {
    return { kind: 'manifest', owner: segments[1], repo: segments[2] };
  }

  // /ota/:repo/status  OR  /ota/:owner/:repo/status
  if (segments.length === 3 && segments[2] === 'status') {
    return { kind: 'status', owner: defaultOwner, repo: segments[1] };
  }
  if (segments.length === 4 && segments[3] === 'status') {
    return { kind: 'status', owner: segments[1], repo: segments[2] };
  }

  // /ota/:owner/:repo/assets/:runtimeVersion/:platform/<assetPath...>
  if (segments.length >= 7 && segments[3] === 'assets') {
    return {
      kind: 'asset',
      owner: segments[1],
      repo: segments[2],
      runtimeVersion: segments[4],
      platform: segments[5],
      assetPath: segments.slice(6).join('/'),
    };
  }

  return { kind: 'unknown' };
}

async function handleManifest(
  request: Request,
  env: Env,
  owner: string,
  repo: string,
  workerOrigin: string
): Promise<Response> {
  const url = new URL(request.url);
  const platform = (
    request.headers.get('expo-platform') ||
    url.searchParams.get('platform') ||
    'android'
  ).trim();
  const runtimeVersion = (
    request.headers.get('expo-runtime-version') ||
    url.searchParams.get('runtime-version') ||
    ''
  ).trim();

  if (!isSafeSegment(owner) || !isSafeSegment(repo) || !isSafeSegment(platform)) {
    return new Response('Invalid app or platform segment', { status: 400 });
  }
  if (!isSafeSegment(runtimeVersion)) {
    return new Response('Missing or invalid expo-runtime-version header', { status: 400 });
  }

  const branch = env.OTA_BRANCH || 'ota-updates';
  const rawManifestUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${runtimeVersion}/${platform}/manifest.json`;

  const upstream = await fetch(rawManifestUrl, {
    headers: githubHeaders(env),
    cf: { cacheTtl: 30, cacheEverything: true } as RequestInitCfProperties,
  });

  if (upstream.status === 404) {
    return noUpdateResponse();
  }
  if (!upstream.ok) {
    return new Response(`Upstream error (${upstream.status})`, { status: 502 });
  }

  const stored = (await upstream.json()) as StoredManifest;
  const currentUpdateId = (request.headers.get('expo-current-update-id') || '').trim();
  if (currentUpdateId && currentUpdateId.toLowerCase() === stored.id.toLowerCase()) {
    return noUpdateResponse();
  }

  const toPublicAsset = (asset: StoredAsset) => {
    const cleanPath = asset.path.replace(/^\/+/, '');
    return {
      hash: asset.hash,
      key: asset.key,
      ...(asset.fileExtension ? { fileExtension: asset.fileExtension } : {}),
      contentType: asset.contentType || contentTypeFromPath(cleanPath),
      url: `${workerOrigin}/ota/${owner}/${repo}/assets/${runtimeVersion}/${platform}/${cleanPath}`,
    };
  };

  const manifest = {
    id: stored.id,
    createdAt: stored.createdAt,
    runtimeVersion: stored.runtimeVersion,
    launchAsset: toPublicAsset(stored.launchAsset),
    assets: (stored.assets || []).map(toPublicAsset),
    metadata: stored.metadata ?? {},
    extra: stored.extra ?? {},
  };

  const accept = request.headers.get('Accept') || '';
  if (accept.includes('application/json') && !accept.includes('multipart/mixed')) {
    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: {
        'Content-Type': 'application/expo+json; charset=utf-8',
        'expo-protocol-version': '1',
        'expo-sfv-version': '0',
        'cache-control': 'private, max-age=0',
      },
    });
  }

  return buildMultipartResponse([
    { name: 'manifest', body: JSON.stringify(manifest) },
    { name: 'extensions', body: JSON.stringify({ assetRequestHeaders: {} }) },
  ]);
}

async function handleAsset(
  env: Env,
  owner: string,
  repo: string,
  runtimeVersion: string,
  platform: string,
  assetPath: string
): Promise<Response> {
  if (
    !isSafeSegment(owner) ||
    !isSafeSegment(repo) ||
    !isSafeSegment(runtimeVersion) ||
    !isSafeSegment(platform) ||
    assetPath.includes('..')
  ) {
    return new Response('Invalid asset path', { status: 400 });
  }

  const branch = env.OTA_BRANCH || 'ota-updates';
  const rawAssetUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${runtimeVersion}/${platform}/${assetPath}`;

  const upstream = await fetch(rawAssetUrl, {
    headers: githubHeaders(env),
    cf: { cacheTtl: 86400, cacheEverything: true } as RequestInitCfProperties,
  });

  if (!upstream.ok) {
    return new Response('Asset not found', { status: upstream.status === 404 ? 404 : 502 });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentTypeFromPath(assetPath),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers':
            'expo-platform, expo-runtime-version, expo-protocol-version, expo-current-update-id, accept',
        },
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const url = new URL(request.url);
    const defaultOwner = env.DEFAULT_GITHUB_OWNER || 'localhost94';
    const route = parseRoute(url.pathname, defaultOwner);

    switch (route.kind) {
      case 'health':
        return Response.json({
          status: 'ok',
          service: 'expo-ota-hub',
          defaultOwner,
          usage: {
            shortUrl: `${url.origin}/ota/<repo-name>/manifest`,
            fullUrl: `${url.origin}/ota/<github-owner>/<repo-name>/manifest`,
          },
        });

      case 'manifest':
        return handleManifest(request, env, route.owner!, route.repo!, url.origin);

      case 'asset':
        return handleAsset(
          env,
          route.owner!,
          route.repo!,
          route.runtimeVersion!,
          route.platform!,
          route.assetPath!
        );

      case 'status': {
        const rv = url.searchParams.get('runtimeVersion') || '1.1.0';
        const platform = url.searchParams.get('platform') || 'android';
        const branch = env.OTA_BRANCH || 'ota-updates';
        const rawUrl = `https://raw.githubusercontent.com/${route.owner}/${route.repo}/${branch}/${rv}/${platform}/manifest.json`;
        const res = await fetch(rawUrl, { headers: githubHeaders(env) });
        if (!res.ok) {
          return Response.json({ app: `${route.owner}/${route.repo}`, runtimeVersion: rv, published: false });
        }
        const manifest = (await res.json()) as StoredManifest;
        return Response.json({
          app: `${route.owner}/${route.repo}`,
          runtimeVersion: rv,
          platform,
          published: true,
          updateId: manifest.id,
          createdAt: manifest.createdAt,
          assetCount: manifest.assets?.length ?? 0,
        });
      }

      default:
        return new Response('Not Found', { status: 404 });
    }
  },
};
