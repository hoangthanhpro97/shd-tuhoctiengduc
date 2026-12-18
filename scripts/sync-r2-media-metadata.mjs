/* global process, console, URL */
/**
 * Idempotent Cloudflare R2 metadata & learning_lessons.audio_asset_id sync script (WP-ACAD-01A).
 *
 * Modes:
 *   --dry-run                Read-only plan (default when neither --dry-run nor --apply is passed).
 *   --apply                  Persist verified asset metadata and link learning_lessons.audio_asset_id.
 *   --test                   Use TEST_DATABASE_URL instead of MIGRATOR_DATABASE_URL / DATABASE_URL.
 *   --concurrency=N          Parallel HeadObject calls (default 8, max 20).
 *   --force-head             Re-check assets even if file_size_bytes/mime_type/checksum are populated.
 *   --mark-missing           In --apply mode, set upload_status='missing' for 404 HeadObject responses.
 *   --create-missing-assets  In --apply mode (when R2 creds exist), insert missing lesson audio assets ONLY
 *                            after HeadObject confirms the object exists on R2.
 *   --no-dotenv              Skip loading local .env file (useful for offline/test credential isolation).
 *
 * Safe invariants:
 *   - Never fabricates file_size_bytes, mime_type, or checksum when R2 credentials are missing or 404.
 *   - Preserves existing 64-char sha256_checksum; only backfills ETag when sha256_checksum IS NULL.
 *   - Only updates learning_lessons.audio_asset_id WHERE audio_asset_id IS NULL (idempotent).
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createDatabasePool, loadLocalEnv } from '../packages/db/dist/client.js';

export const AUDIO_LESSON_TYPES = ['hoeren', 'diktat', 'shadowing', 'sprechen'];
export const DEFAULT_R2_BUCKET = 'shd-audio-tuhoctiengduc';
const DEFAULT_CONCURRENCY = 8;
const MAX_CONCURRENCY = 20;

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

export function normalizeETag(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^W\//u, '').replace(/^"+|"+$/gu, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 128) : null;
}

export function normalizeR2ObjectKey(storagePath) {
  if (typeof storagePath !== 'string') return '';
  const cleaned = storagePath.trim().replace(/^\/(?:audio|media)\//u, '').replace(/^\/+/u, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\')) return '';
  return cleaned;
}

function pushRef(target, seen, value) {
  if (typeof value !== 'string') return;
  const trimmed = value.trim();
  if (!trimmed || seen.has(trimmed)) return;
  seen.add(trimmed);
  target.push(trimmed);
}

export function extractAudioRefsFromLessonPayload(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const refs = [];
  const seen = new Set();
  const rec = payload;

  for (const key of [
    'audioUrl',
    'audio_url',
    'storagePath',
    'storage_path',
    'storageKey',
    'storage_key',
    'audioStoragePath',
    'audioKey',
  ]) {
    pushRef(refs, seen, rec[key]);
  }

  for (const nestedKey of ['media', 'stimulus', 'audio']) {
    const nested = rec[nestedKey];
    if (nested && typeof nested === 'object') {
      pushRef(refs, seen, nested.audioUrl);
      pushRef(refs, seen, nested.audio_url);
      pushRef(refs, seen, nested.storagePath);
      pushRef(refs, seen, nested.storageKey);
      pushRef(refs, seen, nested.storage_key);
    }
  }

  for (const listKey of ['items', 'sentences', 'tracks', 'parts']) {
    const list = rec[listKey];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      for (const field of [
        'audioUrl',
        'audio_url',
        'audioUrlMale',
        'audioUrlFemale',
        'storagePath',
        'storageKey',
        'storage_key',
      ]) {
        pushRef(refs, seen, item[field]);
      }
    }
  }

  return refs;
}

export function buildAssetPathCandidates(rawRef) {
  if (typeof rawRef !== 'string') return [];
  const trimmed = rawRef.trim();
  if (!trimmed) return [];

  const candidates = new Set();
  const addNormalized = (pathValue) => {
    let decoded = pathValue.trim();
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // keep raw pathValue
    }
    const [withoutHash] = decoded.split('#');
    const [withoutQuery] = (withoutHash ?? '').split('?');
    if (!withoutQuery || withoutQuery.includes('..') || withoutQuery.includes('\\')) return;
    const stripped = withoutQuery.replace(/^\/+/u, '');
    if (!stripped) return;
    if (stripped.startsWith('audio/') || stripped.startsWith('media/')) {
      candidates.add(`/${stripped}`);
    } else {
      candidates.add(`/${stripped}`);
      candidates.add(`/audio/${stripped}`);
      candidates.add(`/media/${stripped}`);
    }
  };

  if (/^https?:\/\//iu.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const streamPath = parsed.searchParams.get('path');
      if (parsed.pathname.includes('/api/v1/media/stream') && streamPath) {
        addNormalized(streamPath);
      } else {
        addNormalized(parsed.pathname);
      }
    } catch {
      // ignore invalid URL
    }
  } else if (trimmed.startsWith('/api/v1/media/stream')) {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      const streamPath = parsed.searchParams.get('path');
      if (streamPath) addNormalized(streamPath);
    } catch {
      // ignore invalid query
    }
  } else {
    addNormalized(trimmed);
  }

  return [...candidates];
}

export function readR2Config(env = process.env) {
  const endpoint = (env.R2_S3_ENDPOINT ?? '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID ?? '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY ?? '').trim();
  const bucketName = (env.R2_BUCKET_NAME ?? '').trim() || DEFAULT_R2_BUCKET;

  const missing = [];
  if (!endpoint) missing.push('R2_S3_ENDPOINT');
  if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');

  if (missing.length > 0) {
    return { ok: false, missing };
  }

  let isLocalEndpoint = false;
  try {
    const host = new URL(endpoint).hostname;
    isLocalEndpoint = host === '127.0.0.1' || host === 'localhost';
  } catch {
    return { ok: false, missing: ['R2_S3_ENDPOINT(invalid)'] };
  }

  const forcePathStyle =
    isLocalEndpoint || (env.R2_FORCE_PATH_STYLE ?? '').trim().toLowerCase() === 'true';

  return {
    ok: true,
    config: {
      endpoint,
      accessKeyId,
      secretAccessKey,
      bucketName,
      forcePathStyle,
    },
  };
}

function isNotFoundError(err) {
  if (!err || typeof err !== 'object') return false;
  const status = err.$metadata?.httpStatusCode;
  return status === 404 || err.name === 'NotFound' || err.name === 'NoSuchKey';
}

function createS3HeadFetcher(config) {
  const client = new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async headObject(key) {
      try {
        const res = await client.send(
          new HeadObjectCommand({
            Bucket: config.bucketName,
            Key: key,
          }),
        );
        return {
          exists: true,
          contentLength:
            typeof res.ContentLength === 'number' && Number.isFinite(res.ContentLength)
              ? res.ContentLength
              : 0,
          contentType: typeof res.ContentType === 'string' && res.ContentType.trim() ? res.ContentType.trim() : null,
          eTag: normalizeETag(res.ETag),
        };
      } catch (err) {
        if (isNotFoundError(err)) {
          return { exists: false, contentLength: 0, contentType: null, eTag: null };
        }
        throw err;
      }
    },
    destroy() {
      client.destroy();
    },
  };
}

async function runWithConcurrency(items, concurrency, worker) {
  if (items.length === 0) return;
  let index = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const workers = Array.from({ length: limit }, async () => {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) break;
      await worker(items[current], current);
    }
  });
  await Promise.all(workers);
}

async function readSnapshot(client) {
  const [assetRes, lessonRes] = await Promise.all([
    client.query(`
      SELECT
        COUNT(*)::int AS total_assets,
        COUNT(*) FILTER (WHERE asset_type LIKE 'audio%')::int AS audio_total,
        COUNT(*) FILTER (WHERE asset_type LIKE 'audio%' AND COALESCE(file_size_bytes, 0) <= 0)::int AS audio_missing_size,
        COUNT(*) FILTER (WHERE asset_type LIKE 'audio%' AND COALESCE(file_size_bytes, 0) > 0)::int AS audio_with_size,
        COUNT(*) FILTER (WHERE asset_type LIKE 'audio%' AND upload_status = 'verified')::int AS audio_verified,
        COUNT(*) FILTER (WHERE asset_type LIKE 'audio%' AND upload_status = 'pending')::int AS audio_pending,
        COUNT(*) FILTER (WHERE asset_type LIKE 'audio%' AND upload_status IN ('missing', 'failed'))::int AS audio_missing_or_failed,
        COALESCE(SUM(CASE WHEN asset_type LIKE 'audio%' AND COALESCE(file_size_bytes, 0) > 0 THEN file_size_bytes ELSE 0 END), 0)::bigint::text AS audio_total_bytes
      FROM assets
    `),
    client.query(
      `SELECT
         COUNT(*)::int AS total_lessons,
         COUNT(*) FILTER (WHERE lesson_type = ANY($1::text[]))::int AS audio_lessons_total,
         COUNT(*) FILTER (WHERE lesson_type = ANY($1::text[]) AND audio_asset_id IS NULL)::int AS audio_lessons_missing_fk,
         COUNT(*) FILTER (WHERE lesson_type = ANY($1::text[]) AND audio_asset_id IS NOT NULL)::int AS audio_lessons_linked
       FROM learning_lessons`,
      [AUDIO_LESSON_TYPES],
    ),
  ]);
  const a = assetRes.rows[0];
  const l = lessonRes.rows[0];
  return {
    assets: {
      total: Number(a.total_assets),
      audioTotal: Number(a.audio_total),
      audioMissingSize: Number(a.audio_missing_size),
      audioWithSize: Number(a.audio_with_size),
      audioVerified: Number(a.audio_verified),
      audioPending: Number(a.audio_pending),
      audioMissingOrFailed: Number(a.audio_missing_or_failed),
      audioTotalBytes: Number(a.audio_total_bytes),
    },
    lessons: {
      total: Number(l.total_lessons),
      audioLessonsTotal: Number(l.audio_lessons_total),
      audioLessonsMissingFk: Number(l.audio_lessons_missing_fk),
      audioLessonsLinked: Number(l.audio_lessons_linked),
    },
  };
}

function inferAssetType(mimeType, storagePath) {
  const mime = (mimeType ?? '').toLowerCase();
  if (mime === 'application/pdf') return 'document_pdf';
  if (mime === 'image/png') return 'image_png';
  if (mime === 'image/webp') return 'image_webp';
  if (mime === 'image/jpeg') return 'image_jpg';
  const lower = storagePath.toLowerCase();
  if (lower.endsWith('.pdf')) return 'document_pdf';
  if (lower.endsWith('.png')) return 'image_png';
  if (lower.endsWith('.webp')) return 'image_webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image_jpg';
  return 'audio_mp3';
}

export async function syncR2MediaMetadata(options) {
  const {
    client,
    apply = false,
    forceHead = false,
    markMissing = false,
    createMissingAssets = false,
    concurrency = DEFAULT_CONCURRENCY,
    env = process.env,
    headObject: customHeadObject,
  } = options;

  const before = await readSnapshot(client);

  // Phase 1: Sync assets metadata via HeadObject
  const candidateAssetsRes = await client.query(
    forceHead
      ? `SELECT id, asset_type, storage_path, file_size_bytes, mime_type, upload_status, sha256_checksum
           FROM assets
          ORDER BY storage_path ASC`
      : `SELECT id, asset_type, storage_path, file_size_bytes, mime_type, upload_status, sha256_checksum
           FROM assets
          WHERE COALESCE(file_size_bytes, 0) <= 0
             OR mime_type IS NULL
             OR sha256_checksum IS NULL
             OR upload_status = 'pending'
          ORDER BY storage_path ASC`,
  );
  const candidateAssets = candidateAssetsRes.rows;

  const r2Check = customHeadObject ? { ok: true, config: { bucketName: 'custom-head' } } : readR2Config(env);
  const r2Report = {
    status: r2Check.ok ? 'checked' : 'skipped_no_r2_creds',
    bucketName: r2Check.ok ? r2Check.config.bucketName : null,
    missingVars: r2Check.ok ? [] : r2Check.missing,
    candidatesCount: candidateAssets.length,
    wouldUpdateCount: 0,
    updatedCount: 0,
    unchangedCount: 0,
    notFoundCount: 0,
    markedMissingCount: 0,
    errorCount: 0,
    notFoundKeys: [],
    errors: [],
    sampleChanges: [],
  };

  let s3Fetcher = null;
  const headFn = customHeadObject
    ? customHeadObject
    : r2Check.ok
      ? ((s3Fetcher = createS3HeadFetcher(r2Check.config)), s3Fetcher.headObject)
      : null;

  try {
    if (headFn && candidateAssets.length > 0) {
      await runWithConcurrency(candidateAssets, concurrency, async (asset) => {
        const key = normalizeR2ObjectKey(asset.storage_path);
        if (!key) {
          r2Report.errorCount += 1;
          r2Report.errors.push({ storagePath: asset.storage_path, reason: 'INVALID_STORAGE_PATH' });
          return;
        }
        try {
          const head = await headFn(key);
          if (!head.exists) {
            r2Report.notFoundCount += 1;
            if (r2Report.notFoundKeys.length < 50) r2Report.notFoundKeys.push(key);
            if (apply && markMissing && asset.upload_status !== 'missing') {
              await client.query(
                `UPDATE assets SET upload_status = 'missing', updated_at = now() WHERE id = $1`,
                [asset.id],
              );
              r2Report.markedMissingCount += 1;
            }
            return;
          }

          const currentSize = asset.file_size_bytes !== null ? Number(asset.file_size_bytes) : null;
          const nextSize = head.contentLength > 0 ? head.contentLength : null;
          const resolvedSize = nextSize ?? currentSize;
          const resolvedMime = head.contentType ?? asset.mime_type ?? null;
          const resolvedChecksum = asset.sha256_checksum ?? head.eTag ?? null;
          const changed =
            resolvedSize !== currentSize ||
            resolvedMime !== asset.mime_type ||
            resolvedChecksum !== asset.sha256_checksum ||
            asset.upload_status !== 'verified';

          if (!changed) {
            r2Report.unchangedCount += 1;
            return;
          }

          if (r2Report.sampleChanges.length < 15) {
            r2Report.sampleChanges.push({
              storagePath: asset.storage_path,
              key,
              fileSizeBytes: resolvedSize,
              mimeType: resolvedMime,
              checksum: resolvedChecksum,
              uploadStatus: 'verified',
            });
          }

          if (!apply) {
            r2Report.wouldUpdateCount += 1;
            return;
          }

          await client.query(
            `UPDATE assets
                SET file_size_bytes = COALESCE($2::bigint, file_size_bytes),
                    mime_type = COALESCE($3::varchar, mime_type),
                    sha256_checksum = COALESCE(sha256_checksum, $4::varchar),
                    upload_status = 'verified',
                    verified_at = COALESCE(verified_at, now()),
                    updated_at = now()
              WHERE id = $1`,
            [asset.id, nextSize, head.contentType, head.eTag],
          );
          r2Report.updatedCount += 1;
        } catch (err) {
          r2Report.errorCount += 1;
          if (r2Report.errors.length < 50) {
            r2Report.errors.push({
              storagePath: asset.storage_path,
              key,
              reason: err instanceof Error ? err.message : String(err),
            });
          }
        }
      });
    }

    // Phase 2: Link learning_lessons.audio_asset_id for audio lesson types
    const [allAssetsRes, unlinkedLessonsRes] = await Promise.all([
      client.query(`SELECT id, storage_path, asset_type, upload_status FROM assets`),
      client.query(
        `SELECT id, slug, lesson_type, payload
           FROM learning_lessons
          WHERE lesson_type = ANY($1::text[])
            AND audio_asset_id IS NULL
          ORDER BY lesson_type ASC, slug ASC`,
        [AUDIO_LESSON_TYPES],
      ),
    ]);

    const exactAssetMap = new Map();
    const lowerAssetMap = new Map();
    for (const row of allAssetsRes.rows) {
      exactAssetMap.set(row.storage_path, row);
      lowerAssetMap.set(row.storage_path.toLowerCase(), row);
    }

    const lessonReport = {
      candidatesCount: unlinkedLessonsRes.rows.length,
      wouldLinkCount: 0,
      linkedCount: 0,
      createdAssetsCount: 0,
      unmatchedInAssetsCount: 0,
      noAudioReferenceCount: 0,
      sampleLinks: [],
      unmatchedInAssets: [],
      noAudioReference: [],
    };

    for (const lesson of unlinkedLessonsRes.rows) {
      const refs = extractAudioRefsFromLessonPayload(lesson.payload);
      if (refs.length === 0) {
        lessonReport.noAudioReferenceCount += 1;
        lessonReport.noAudioReference.push({ slug: lesson.slug, lessonType: lesson.lesson_type });
        continue;
      }

      let matchedAsset = null;
      let matchedCandidate = null;
      const triedCandidates = [];
      for (const ref of refs) {
        const candidates = buildAssetPathCandidates(ref);
        for (const candidate of candidates) {
          triedCandidates.push(candidate);
          const found =
            exactAssetMap.get(candidate) ?? lowerAssetMap.get(candidate.toLowerCase()) ?? null;
          if (found) {
            matchedAsset = found;
            matchedCandidate = candidate;
            break;
          }
        }
        if (matchedAsset) break;
      }

      if (!matchedAsset && createMissingAssets && apply && headFn) {
        const preferred = triedCandidates.find((c) => c.startsWith('/audio/')) ?? triedCandidates[0];
        if (preferred) {
          const key = normalizeR2ObjectKey(preferred);
          if (key) {
            try {
              const head = await headFn(key);
              if (head.exists && head.contentLength > 0) {
                const assetType = inferAssetType(head.contentType, preferred);
                const inserted = await client.query(
                  `INSERT INTO assets (asset_type, storage_path, file_size_bytes, mime_type, upload_status, sha256_checksum, verified_at)
                   VALUES ($1, $2, $3, $4, 'verified', $5, now())
                   ON CONFLICT (storage_path) DO UPDATE
                     SET file_size_bytes = COALESCE(EXCLUDED.file_size_bytes, assets.file_size_bytes),
                         mime_type = COALESCE(EXCLUDED.mime_type, assets.mime_type),
                         sha256_checksum = COALESCE(assets.sha256_checksum, EXCLUDED.sha256_checksum),
                         upload_status = 'verified',
                         verified_at = COALESCE(assets.verified_at, now()),
                         updated_at = now()
                   RETURNING id, storage_path, asset_type, upload_status`,
                  [assetType, preferred, head.contentLength, head.contentType ?? 'audio/mpeg', head.eTag],
                );
                matchedAsset = inserted.rows[0];
                matchedCandidate = preferred;
                exactAssetMap.set(matchedAsset.storage_path, matchedAsset);
                lowerAssetMap.set(matchedAsset.storage_path.toLowerCase(), matchedAsset);
                lessonReport.createdAssetsCount += 1;
              }
            } catch {
              // Fall through to unmatchedInAssets
            }
          }
        }
      }

      if (!matchedAsset) {
        lessonReport.unmatchedInAssetsCount += 1;
        lessonReport.unmatchedInAssets.push({
          slug: lesson.slug,
          lessonType: lesson.lesson_type,
          firstRef: refs[0],
        });
        continue;
      }

      if (lessonReport.sampleLinks.length < 25) {
        lessonReport.sampleLinks.push({
          slug: lesson.slug,
          lessonType: lesson.lesson_type,
          assetId: matchedAsset.id,
          storagePath: matchedAsset.storage_path,
          matchedVia: matchedCandidate,
        });
      }

      if (!apply) {
        lessonReport.wouldLinkCount += 1;
        continue;
      }

      const upd = await client.query(
        `UPDATE learning_lessons
            SET audio_asset_id = $2,
                updated_at = now()
          WHERE id = $1
            AND audio_asset_id IS NULL`,
        [lesson.id, matchedAsset.id],
      );
      if (upd.rowCount > 0) {
        lessonReport.linkedCount += 1;
      }
    }

    const after = await readSnapshot(client);
    return {
      mode: apply ? 'apply' : 'dry-run',
      before,
      r2Metadata: r2Report,
      lessonAudioLinks: lessonReport,
      after,
    };
  } finally {
    if (s3Fetcher) s3Fetcher.destroy();
  }
}

function resolveConcurrency(argv) {
  const arg = argv.find((item) => item.startsWith('--concurrency='));
  const raw = arg ? Number.parseInt(arg.split('=')[1] ?? '', 10) : DEFAULT_CONCURRENCY;
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_CONCURRENCY;
  return Math.min(raw, MAX_CONCURRENCY);
}

async function runCli() {
  const argv = process.argv;
  const noDotenv = argv.includes('--no-dotenv');
  if (!noDotenv) {
    loadLocalEnv(repoRoot);
  }

  const apply = argv.includes('--apply') && !argv.includes('--dry-run');
  const useTestDatabase = argv.includes('--test');
  const forceHead = argv.includes('--force-head');
  const markMissing = argv.includes('--mark-missing');
  const createMissingAssets = argv.includes('--create-missing-assets');
  const concurrency = resolveConcurrency(argv);

  const envKey = useTestDatabase ? 'TEST_DATABASE_URL' : 'MIGRATOR_DATABASE_URL';
  const connectionString =
    process.env[envKey] || (!useTestDatabase ? process.env.DATABASE_URL : undefined);
  if (!connectionString) {
    throw new Error(`${envKey} (or DATABASE_URL) is required`);
  }

  const pool = createDatabasePool(connectionString);
  const client = await pool.connect();
  try {
    const report = await syncR2MediaMetadata({
      client,
      apply,
      forceHead,
      markMissing,
      createMissingAssets,
      concurrency,
      env: process.env,
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runCli().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
