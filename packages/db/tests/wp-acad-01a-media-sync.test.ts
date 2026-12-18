import { describe, expect, it, vi } from 'vitest';
import {
  AUDIO_LESSON_TYPES,
  buildAssetPathCandidates,
  extractAudioRefsFromLessonPayload,
  normalizeETag,
  normalizeR2ObjectKey,
  readR2Config,
  syncR2MediaMetadata,
} from '../../../scripts/sync-r2-media-metadata.mjs';

describe('WP-ACAD-01A: R2 media metadata & lesson audio FK sync', () => {
  it('extracts audio refs across top-level, nested, and list fields and builds safe path candidates', () => {
    expect(AUDIO_LESSON_TYPES).toEqual(['hoeren', 'diktat', 'shadowing', 'sprechen']);
    expect(
      extractAudioRefsFromLessonPayload({
        audioUrl: '/audio/osd-b1/test-01-teil-1.mp3',
        storage_key: 'osd-b1/test-01-teil-2.mp3',
        items: [
          { audioUrlMale: '/audio/diktat/nam-013.mp3' },
          { audioUrlFemale: '/audio/diktat/nu-001.mp3' },
          { audioUrl: '/audio/osd-b1/test-01-teil-1.mp3' },
        ],
      }),
    ).toEqual([
      '/audio/osd-b1/test-01-teil-1.mp3',
      'osd-b1/test-01-teil-2.mp3',
      '/audio/diktat/nam-013.mp3',
      '/audio/diktat/nu-001.mp3',
    ]);

    expect(buildAssetPathCandidates('osd-b1/test-01-teil-1.mp3')).toContain(
      '/audio/osd-b1/test-01-teil-1.mp3',
    );
    expect(
      buildAssetPathCandidates('/api/v1/media/stream?path=%2Faudio%2Fdiktat%2Fnam-013.mp3'),
    ).toEqual(['/audio/diktat/nam-013.mp3']);
    expect(
      buildAssetPathCandidates('https://cdn.example.invalid/goethe-b1/test-01-teil-1.mp3?v=2'),
    ).toContain('/audio/goethe-b1/test-01-teil-1.mp3');
    expect(buildAssetPathCandidates('../../etc/passwd')).toEqual([]);

    expect(normalizeR2ObjectKey('/audio/osd-b2/test-05-aufgabe-1.mp3')).toBe(
      'osd-b2/test-05-aufgabe-1.mp3',
    );
    expect(normalizeETag('W/"abc123def456"')).toBe('abc123def456');
  });

  it('reports skipped_no_r2_creds without fabricating byte sizes when credentials are missing', async () => {
    const check = readR2Config({});
    expect(check.ok).toBe(false);

    const queries: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        queries.push(norm);
        if (norm.includes('AS audio_missing_size')) {
          return {
            rows: [
              {
                total_assets: 1,
                audio_total: 1,
                audio_missing_size: 1,
                audio_with_size: 0,
                audio_verified: 1,
                audio_pending: 0,
                audio_missing_or_failed: 0,
                audio_total_bytes: '0',
              },
            ],
          };
        }
        if (norm.includes('AS audio_lessons_missing_fk')) {
          return {
            rows: [
              {
                total_lessons: 1,
                audio_lessons_total: 1,
                audio_lessons_missing_fk: 1,
                audio_lessons_linked: 0,
              },
            ],
          };
        }
        if (norm.startsWith('SELECT id, asset_type, storage_path')) {
          return {
            rows: [
              {
                id: 'asset-1',
                asset_type: 'audio_mp3',
                storage_path: '/audio/osd-b1/test-01-teil-1.mp3',
                file_size_bytes: null,
                mime_type: 'audio/mpeg',
                upload_status: 'verified',
                sha256_checksum: null,
              },
            ],
          };
        }
        if (norm === 'SELECT id, storage_path, asset_type, upload_status FROM assets') {
          return {
            rows: [
              {
                id: 'asset-1',
                storage_path: '/audio/osd-b1/test-01-teil-1.mp3',
                asset_type: 'audio_mp3',
                upload_status: 'verified',
              },
            ],
          };
        }
        if (norm.startsWith('SELECT id, slug, lesson_type, payload FROM learning_lessons')) {
          return { rows: [] };
        }
        return { rows: [], rowCount: 0 };
      }),
    };

    const report = await syncR2MediaMetadata({ client, apply: true, env: {} });
    expect(report.r2Metadata.status).toBe('skipped_no_r2_creds');
    expect(report.r2Metadata.updatedCount).toBe(0);
    expect(queries.some((q) => q.startsWith('UPDATE assets'))).toBe(false);
  });

  it('supports dry-run, apply, 404 handling, and idempotent lesson audio_asset_id linking', async () => {
    const assets = [
      {
        id: 'asset-1',
        asset_type: 'audio_mp3',
        storage_path: '/audio/osd-b1/test-01-teil-1.mp3',
        file_size_bytes: null as number | null,
        mime_type: null as string | null,
        upload_status: 'pending',
        sha256_checksum: null as string | null,
      },
      {
        id: 'asset-2',
        asset_type: 'audio_mp3',
        storage_path: '/audio/diktat/nam-013.mp3',
        file_size_bytes: null as number | null,
        mime_type: 'audio/mpeg',
        upload_status: 'verified',
        sha256_checksum: 'a'.repeat(64),
      },
      {
        id: 'asset-404',
        asset_type: 'audio_mp3',
        storage_path: '/audio/osd-b2/missing.mp3',
        file_size_bytes: null as number | null,
        mime_type: 'audio/mpeg',
        upload_status: 'pending',
        sha256_checksum: null as string | null,
      },
    ];
    const lessons = [
      {
        id: 'l-hoeren',
        slug: 'hoeren-1',
        lesson_type: 'hoeren',
        audio_asset_id: null as string | null,
        payload: { audioUrl: '/audio/osd-b1/test-01-teil-1.mp3' },
      },
      {
        id: 'l-diktat',
        slug: 'diktat-1',
        lesson_type: 'diktat',
        audio_asset_id: null as string | null,
        payload: { items: [{ audioUrl: '/audio/diktat/nam-013.mp3' }] },
      },
      {
        id: 'l-shadowing',
        slug: 'shadowing-1',
        lesson_type: 'shadowing',
        audio_asset_id: null as string | null,
        payload: { storage_key: 'osd-b1/test-01-teil-1.mp3' },
      },
      {
        id: 'l-sprechen-no-audio',
        slug: 'sprechen-1',
        lesson_type: 'sprechen',
        audio_asset_id: null as string | null,
        payload: { topic: 'Party planen' },
      },
      {
        id: 'l-unmatched',
        slug: 'diktat-unmatched',
        lesson_type: 'diktat',
        audio_asset_id: null as string | null,
        payload: { items: [{ audioUrl: '/audio/diktat/not-in-db.mp3' }] },
      },
    ];

    const client = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        if (norm.includes('AS audio_missing_size')) {
          return {
            rows: [
              {
                total_assets: assets.length,
                audio_total: assets.length,
                audio_missing_size: assets.filter((a) => (a.file_size_bytes ?? 0) <= 0).length,
                audio_with_size: assets.filter((a) => (a.file_size_bytes ?? 0) > 0).length,
                audio_verified: assets.filter((a) => a.upload_status === 'verified').length,
                audio_pending: assets.filter((a) => a.upload_status === 'pending').length,
                audio_missing_or_failed: assets.filter((a) => a.upload_status === 'missing').length,
                audio_total_bytes: String(
                  assets.reduce((s, a) => s + ((a.file_size_bytes ?? 0) > 0 ? a.file_size_bytes! : 0), 0),
                ),
              },
            ],
          };
        }
        if (norm.includes('AS audio_lessons_missing_fk')) {
          return {
            rows: [
              {
                total_lessons: lessons.length,
                audio_lessons_total: lessons.length,
                audio_lessons_missing_fk: lessons.filter((l) => l.audio_asset_id === null).length,
                audio_lessons_linked: lessons.filter((l) => l.audio_asset_id !== null).length,
              },
            ],
          };
        }
        if (norm.startsWith('SELECT id, asset_type, storage_path')) {
          return {
            rows: assets.filter(
              (a) =>
                (a.file_size_bytes ?? 0) <= 0 ||
                a.mime_type === null ||
                a.sha256_checksum === null ||
                a.upload_status === 'pending',
            ),
          };
        }
        if (norm.startsWith('UPDATE assets SET file_size_bytes')) {
          const target = assets.find((a) => a.id === params[0]);
          if (target) {
            if (params[1] !== null) target.file_size_bytes = Number(params[1]);
            if (params[2] !== null) target.mime_type = String(params[2]);
            if (target.sha256_checksum === null && params[3] !== null) {
              target.sha256_checksum = String(params[3]);
            }
            target.upload_status = 'verified';
          }
          return { rows: [], rowCount: target ? 1 : 0 };
        }
        if (norm === 'SELECT id, storage_path, asset_type, upload_status FROM assets') {
          return { rows: assets };
        }
        if (norm.startsWith('SELECT id, slug, lesson_type, payload FROM learning_lessons')) {
          return { rows: lessons.filter((l) => l.audio_asset_id === null) };
        }
        if (norm.startsWith('UPDATE learning_lessons SET audio_asset_id')) {
          const target = lessons.find((l) => l.id === params[0] && l.audio_asset_id === null);
          if (target) target.audio_asset_id = String(params[1]);
          return { rows: [], rowCount: target ? 1 : 0 };
        }
        throw new Error(`Unexpected SQL: ${norm}`);
      }),
    };

    const headObject = vi.fn(async (key: string) => {
      if (key === 'osd-b1/test-01-teil-1.mp3') {
        return { exists: true, contentLength: 123456, contentType: 'audio/mpeg', eTag: 'etag-1' };
      }
      if (key === 'diktat/nam-013.mp3') {
        return { exists: true, contentLength: 54321, contentType: 'audio/mpeg', eTag: 'etag-2' };
      }
      return { exists: false, contentLength: 0, contentType: null, eTag: null };
    });

    // Dry-run makes zero mutations
    const dryReport = await syncR2MediaMetadata({ client, apply: false, headObject });
    expect(dryReport.mode).toBe('dry-run');
    expect(dryReport.r2Metadata.wouldUpdateCount).toBe(2);
    expect(dryReport.r2Metadata.updatedCount).toBe(0);
    expect(dryReport.r2Metadata.notFoundCount).toBe(1);
    expect(dryReport.lessonAudioLinks.wouldLinkCount).toBe(3);
    expect(dryReport.lessonAudioLinks.linkedCount).toBe(0);
    expect(dryReport.lessonAudioLinks.noAudioReferenceCount).toBe(1);
    expect(dryReport.lessonAudioLinks.unmatchedInAssetsCount).toBe(1);
    expect(assets[0]?.file_size_bytes).toBeNull();
    expect(lessons[0]?.audio_asset_id).toBeNull();

    // Apply updates assets & links 3 matching lessons while preserving real SHA-256 on asset-2
    const applyReport = await syncR2MediaMetadata({ client, apply: true, headObject });
    expect(applyReport.r2Metadata.updatedCount).toBe(2);
    expect(applyReport.lessonAudioLinks.linkedCount).toBe(3);
    expect(assets[0]).toMatchObject({
      file_size_bytes: 123456,
      mime_type: 'audio/mpeg',
      sha256_checksum: 'etag-1',
      upload_status: 'verified',
    });
    expect(assets[1]?.sha256_checksum).toBe('a'.repeat(64));
    expect(assets[1]?.file_size_bytes).toBe(54321);
    expect(assets[2]?.file_size_bytes).toBeNull();
    expect(lessons.find((l) => l.id === 'l-hoeren')?.audio_asset_id).toBe('asset-1');
    expect(lessons.find((l) => l.id === 'l-diktat')?.audio_asset_id).toBe('asset-2');
    expect(lessons.find((l) => l.id === 'l-shadowing')?.audio_asset_id).toBe('asset-1');
    expect(lessons.find((l) => l.id === 'l-sprechen-no-audio')?.audio_asset_id).toBeNull();

    // Second apply is strictly idempotent (0 updates, 0 new links)
    const secondReport = await syncR2MediaMetadata({ client, apply: true, headObject });
    expect(secondReport.r2Metadata.updatedCount).toBe(0);
    expect(secondReport.lessonAudioLinks.linkedCount).toBe(0);
    expect(secondReport.after.assets.audioWithSize).toBe(2);
    expect(secondReport.after.lessons.audioLessonsLinked).toBe(3);
  });
});
