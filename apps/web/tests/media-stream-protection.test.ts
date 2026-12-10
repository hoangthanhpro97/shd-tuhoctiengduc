import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { resolveProtectedStreamUrl } from '../components/exam-room/core/audioUtils';

type RouteHandler = (request: Request) => Promise<Response>;

const testFixturePath = '/audio/test-fixtures/stream-test.mp3';
const originalAudioStorageBaseUrl = process.env.AUDIO_STORAGE_BASE_URL;

let tempWorkspaceDir = '';
let GET: RouteHandler;
let HEAD: RouteHandler;

describe('Media Stream Protection API & Utils', () => {
  beforeAll(async () => {
    tempWorkspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shd-media-stream-test-'));
    const tempAudioFixtureDir = path.join(tempWorkspaceDir, 'public', 'audio', 'test-fixtures');
    fs.mkdirSync(tempAudioFixtureDir, { recursive: true });
    fs.writeFileSync(path.join(tempAudioFixtureDir, 'stream-test.mp3'), Buffer.alloc(2048, 0x41));

    // Isolate route.ts candidateAudioDirs inside os.tmpdir() so parallel workspace scanners never race on apps/web/public/audio
    vi.resetModules();
    vi.spyOn(process, 'cwd').mockReturnValue(tempWorkspaceDir);
    const routeModule = await import('../app/api/v1/media/stream/route');
    GET = routeModule.GET;
    HEAD = routeModule.HEAD;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalAudioStorageBaseUrl === undefined) {
      delete process.env.AUDIO_STORAGE_BASE_URL;
    } else {
      process.env.AUDIO_STORAGE_BASE_URL = originalAudioStorageBaseUrl;
    }
  });

  afterAll(() => {
    vi.restoreAllMocks();
    if (tempWorkspaceDir) {
      fs.rmSync(tempWorkspaceDir, { recursive: true, force: true });
    }
  });

  it('correctly maps raw audio URL to protected media stream URL', () => {
    const url1 = resolveProtectedStreamUrl('/audio/osd-b1/test-05-teil-1.mp3');
    expect(url1).toBe('/api/v1/media/stream?path=%2Faudio%2Fosd-b1%2Ftest-05-teil-1.mp3');

    const url2 = resolveProtectedStreamUrl('audio/osd-b2/test-01-aufgabe-1.mp3');
    expect(url2).toBe('/api/v1/media/stream?path=%2Faudio%2Fosd-b2%2Ftest-01-aufgabe-1.mp3');

    const blobUrl = 'blob:http://localhost:3000/d74ba125-9a8f';
    expect(resolveProtectedStreamUrl(blobUrl)).toBe(blobUrl);

    const externalUrl = 'https://cdn.example.com/audio/sample.mp3';
    expect(resolveProtectedStreamUrl(externalUrl)).toBe(externalUrl);
  });

  it('returns 400 when path query parameter is missing', async () => {
    const req = new Request('http://localhost:3000/api/v1/media/stream');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Missing path parameter');
  });

  it('rejects path traversal with 400', async () => {
    const req1 = new Request('http://localhost:3000/api/v1/media/stream?path=../../package.json');
    const res1 = await GET(req1);
    expect(res1.status).toBe(400);

    const req2 = new Request('http://localhost:3000/api/v1/media/stream?path=/audio/..%2F..%2Fsecret.mp3');
    const res2 = await GET(req2);
    expect(res2.status).toBe(400);
  });

  it('rejects disallowed extensions with 400', async () => {
    const req = new Request('http://localhost:3000/api/v1/media/stream?path=/audio/test.exe');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Unsupported media type');
  });

  it('returns 404 for non-existent audio file', async () => {
    const req = new Request('http://localhost:3000/api/v1/media/stream?path=/audio/osd-b1/non-existent-test-99.mp3');
    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it('successfully streams valid audio file with octet-stream and security headers', async () => {
    const req = new Request(`http://localhost:3000/api/v1/media/stream?path=${encodeURIComponent(testFixturePath)}`);
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400, immutable');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const contentLength = Number(res.headers.get('Content-Length'));
    expect(contentLength).toBe(2048);

    const buffer = await res.arrayBuffer();
    expect(buffer.byteLength).toBe(2048);
  });

  it('handles HEAD request matching GET headers', async () => {
    const req = new Request(`http://localhost:3000/api/v1/media/stream?path=${encodeURIComponent(testFixturePath)}`);
    const res = await HEAD(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400, immutable');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('proxies from AUDIO_STORAGE_BASE_URL when configured, stripping /audio/ prefix and forcing octet-stream', async () => {
    process.env.AUDIO_STORAGE_BASE_URL = 'https://pub-demo-bucket.r2.dev/';
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      expect(String(input)).toBe('https://pub-demo-bucket.r2.dev/osd-b1/test-01-teil-1.mp3');
      return new Response(Uint8Array.from([1, 2, 3, 4]), {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Length': '4',
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('http://localhost:3000/api/v1/media/stream?path=%2Faudio%2Fosd-b1%2Ftest-01-teil-1.mp3');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(res.headers.get('Content-Length')).toBe('4');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
  });

  it('returns 404 when AUDIO_STORAGE_BASE_URL returns 404', async () => {
    process.env.AUDIO_STORAGE_BASE_URL = 'https://pub-demo-bucket.r2.dev';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));

    const req = new Request(`http://localhost:3000/api/v1/media/stream?path=${encodeURIComponent(testFixturePath)}`);
    const res = await GET(req);
    expect(res.status).toBe(404);
  });
});
