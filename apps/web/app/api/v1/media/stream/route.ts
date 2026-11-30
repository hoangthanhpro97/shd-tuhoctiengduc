import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

export const dynamic = 'force-dynamic';

const candidateAudioDirs = [
  path.resolve(process.cwd(), 'apps/web/public/audio'),
  path.resolve(process.cwd(), 'public/audio'),
  path.resolve(process.cwd(), '../public/audio'),
];

const ALLOWED_EXTENSIONS = new Set(['.mp3', '.m4a', '.wav', '.ogg']);
const STREAM_CACHE_CONTROL = 'public, max-age=86400, immutable';

function getAudioRootDir(): string | null {
  for (const dir of candidateAudioDirs) {
    if (existsSync(dir)) {
      return dir;
    }
  }
  return null;
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function buildStreamHeaders(contentLength?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': STREAM_CACHE_CONTROL,
    'X-Content-Type-Options': 'nosniff',
  };
  if (contentLength) {
    headers['Content-Length'] = contentLength;
  }
  return headers;
}

async function fetchRemoteAudio(
  baseUrl: string,
  subpath: string,
  method: 'GET' | 'HEAD',
): Promise<Response | null> {
  try {
    const cleanBase = baseUrl.replace(/\/+$/u, '');
    const encodedSubpath = subpath
      .split('/')
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const remoteUrl = `${cleanBase}/${encodedSubpath}`;
    const remoteRes = await fetch(remoteUrl, method === 'HEAD' ? { method: 'HEAD' } : undefined);

    if (remoteRes.ok && (method === 'HEAD' || remoteRes.body)) {
      return new Response(method === 'HEAD' ? null : remoteRes.body, {
        status: 200,
        headers: buildStreamHeaders(remoteRes.headers.get('content-length')),
      });
    }
  } catch (err) {
    console.error('Error proxying audio from remote storage:', err);
  }
  return null;
}

async function readLocalAudio(subpath: string, method: 'GET' | 'HEAD'): Promise<Response | null> {
  const audioRootDir = getAudioRootDir();
  if (!audioRootDir) return null;

  const targetPath = path.resolve(audioRootDir, subpath);
  const rel = path.relative(audioRootDir, targetPath);

  if (rel.startsWith('..') || path.isAbsolute(rel) || !existsSync(targetPath)) {
    return null;
  }

  try {
    const fileStat = await stat(targetPath);
    if (!fileStat.isFile()) return null;

    const headers = buildStreamHeaders(String(fileStat.size));
    if (method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }

    const stream = createReadStream(targetPath);
    const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
    return new Response(webStream, { status: 200, headers });
  } catch (err) {
    console.error('Error reading audio file:', err);
    return null;
  }
}

async function handleStreamRequest(request: Request, method: 'GET' | 'HEAD'): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const rawPath = searchParams.get('path');

  if (!rawPath) {
    return jsonError('Missing path parameter', 400);
  }

  if (rawPath.includes('\0') || rawPath.includes('..') || rawPath.includes('://')) {
    return jsonError('Invalid path parameter', 400);
  }

  let subpath = rawPath.replace(/\\/gu, '/').trim();
  while (subpath.startsWith('/')) {
    subpath = subpath.slice(1);
  }
  if (subpath.startsWith('audio/')) {
    subpath = subpath.slice('audio/'.length);
  }

  const ext = path.extname(subpath).toLowerCase();
  if (!subpath || !ALLOWED_EXTENSIONS.has(ext)) {
    return jsonError('Unsupported media type', 400);
  }

  const r2BaseUrl = process.env.AUDIO_STORAGE_BASE_URL?.trim();
  if (r2BaseUrl) {
    const r2Response = await fetchRemoteAudio(r2BaseUrl, subpath, method);
    if (r2Response) return r2Response;
    return jsonError('Audio file not found', 404);
  }

  const localResponse = await readLocalAudio(subpath, method);
  if (localResponse) return localResponse;

  const fallbackCdnBase = process.env.NEXT_PUBLIC_AUDIO_BASE_URL?.trim();
  if (fallbackCdnBase) {
    const cdnResponse = await fetchRemoteAudio(fallbackCdnBase, subpath, method);
    if (cdnResponse) return cdnResponse;
  }

  return jsonError('Audio file not found', 404);
}

export async function GET(request: Request): Promise<Response> {
  return handleStreamRequest(request, 'GET');
}

export async function HEAD(request: Request): Promise<Response> {
  return handleStreamRequest(request, 'HEAD');
}
