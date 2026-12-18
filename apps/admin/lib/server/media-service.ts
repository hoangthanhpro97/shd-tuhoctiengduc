import 'server-only';
import { z } from 'zod';
import {
  buildMediaPreviewUrl,
  createPresignedMediaUpload,
  headR2Object,
  MEDIA_MIME_RULES,
  PresignMediaUploadSchema,
  readR2EnvConfig,
  readR2StorageQuotaBytes,
  type MediaAssetDbType,
} from '../media-presign';
import type { AdminUser } from '../roles';
import { listAdminAuditLogs, recordAdminAuditLog, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';
import { getAdminEnv } from './env';

export type MediaUploadStatus = 'pending' | 'verified' | 'missing' | 'failed';

export interface MediaReferenceInfo {
  kind: 'stimulus' | 'exam_draft';
  id: string;
  label: string;
}

export interface MediaAssetItem {
  id: string;
  assetType: MediaAssetDbType;
  storagePath: string;
  storageKey: string;
  fileSizeBytes: number;
  durationSeconds: number | null;
  mimeType: string | null;
  uploadStatus: MediaUploadStatus;
  sha256Checksum: string | null;
  uploadedBy: string | null;
  originalFilename: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  previewUrl: string;
  referenceCount: number;
  references: MediaReferenceInfo[];
  isOrphan: boolean;
}

export interface MediaUsageSummary {
  quotaBytes: number;
  usedBytes: number;
  usagePct: number;
  totalCount: number;
  verifiedCount: number;
  pendingCount: number;
  missingOrFailedCount: number;
  orphanCount: number;
  byType: {
    audio: { count: number; bytes: number };
    image: { count: number; bytes: number };
    documentPdf: { count: number; bytes: number };
  };
  r2Configured: boolean;
}

export interface MediaVaultPayload {
  items: MediaAssetItem[];
  summary: MediaUsageSummary;
  auditLogs: AdminAuditRecord[];
}

export class MediaServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'MediaServiceError';
  }
}

export const ConfirmMediaUploadSchema = z
  .object({
    assetId: z.string().uuid().optional(),
    storageKey: z
      .string()
      .trim()
      .min(3, 'storageKey không hợp lệ.')
      .max(260)
      .refine((v) => !v.includes('..') && !v.includes('\\'), {
        message: 'storageKey chứa ký tự không an toàn.',
      }),
    sha256Checksum: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/iu, 'SHA-256 checksum phải gồm 64 ký tự hex.')
      .optional(),
    originalFilename: z.string().trim().max(255).optional(),
  })
  .strict();

function inferAssetTypeFromMimeOrPath(mime: string | null, pathOrKey: string): MediaAssetDbType {
  if (mime && MEDIA_MIME_RULES[mime]) {
    return MEDIA_MIME_RULES[mime]!.assetType;
  }
  const lower = pathOrKey.toLowerCase();
  if (lower.endsWith('.pdf')) return 'document_pdf';
  if (lower.endsWith('.png')) return 'image_png';
  if (lower.endsWith('.webp')) return 'image_webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image_jpg';
  return 'audio_mp3';
}

function buildStoragePathFromKey(storageKey: string, assetType: MediaAssetDbType): string {
  if (storageKey.startsWith('/audio/') || storageKey.startsWith('/media/')) {
    return storageKey;
  }
  const cleanKey = storageKey.replace(/^\/+/u, '');
  return assetType === 'audio_mp3' ? `/audio/${cleanKey}` : `/media/${cleanKey}`;
}

export async function prepareMediaUpload(rawInput: unknown, actor: AdminUser) {
  const parsed = PresignMediaUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new MediaServiceError(
      400,
      'VALIDATION_FAILED',
      parsed.error.issues[0]?.message ?? 'Dữ liệu file tải lên không hợp lệ.',
    );
  }

  const r2Config = readR2EnvConfig();
  if (!r2Config.ok) {
    throw new MediaServiceError(
      503,
      'R2_NOT_CONFIGURED',
      `Thiếu cấu hình Cloudflare R2 (${r2Config.missing.join(', ')}). Vui lòng bổ sung vào .env hoặc Vercel Environment Variables (R2_S3_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).`,
      { missingVars: r2Config.missing },
    );
  }

  const pool = getAdminPool();
  const quotaBytes = readR2StorageQuotaBytes();
  const usageRes = await pool.query<{ used_bytes: string | number }>(
    `SELECT COALESCE(SUM(file_size_bytes), 0)::bigint AS used_bytes
       FROM assets
      WHERE upload_status <> 'missing'`,
  );
  const usedBytes = Number(usageRes.rows[0]?.used_bytes ?? 0);
  if (usedBytes + parsed.data.fileSizeBytes > quotaBytes) {
    throw new MediaServiceError(
      409,
      'QUOTA_EXCEEDED',
      `Vượt quá hạn mức lưu trữ R2 (${Math.round(quotaBytes / (1024 * 1024))} MB). Hãy dọn dẹp file mồ côi trước khi tải lên.`,
      { usedBytes, quotaBytes, requestedBytes: parsed.data.fileSizeBytes },
    );
  }

  const { NEXT_PUBLIC_STUDENT_WEB_URL } = getAdminEnv();
  const presigned = await createPresignedMediaUpload(
    parsed.data,
    r2Config.config,
    NEXT_PUBLIC_STUDENT_WEB_URL,
  );

  let assetId: string | null = null;
  try {
    const upsertRes = await pool.query<{ id: string }>(
      `INSERT INTO assets (
         asset_type,
         storage_path,
         file_size_bytes,
         mime_type,
         upload_status,
         uploaded_by,
         original_filename
       ) VALUES ($1, $2, $3, $4, 'pending', $5, $6)
       ON CONFLICT (storage_path) DO UPDATE
       SET asset_type = EXCLUDED.asset_type,
           file_size_bytes = EXCLUDED.file_size_bytes,
           mime_type = EXCLUDED.mime_type,
           upload_status = 'pending',
           uploaded_by = EXCLUDED.uploaded_by,
           original_filename = EXCLUDED.original_filename,
           verified_at = NULL,
           updated_at = now()
       RETURNING id`,
      [
        presigned.assetType,
        presigned.storagePath,
        parsed.data.fileSizeBytes,
        parsed.data.contentType,
        actor.email,
        parsed.data.fileName,
      ],
    );
    assetId = upsertRes.rows[0]?.id ?? null;
  } catch {
    assetId = null;
  }

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PRESIGN_MEDIA_UPLOAD',
    targetType: 'media_asset',
    targetId: presigned.storageKey,
    metadata: {
      folder: parsed.data.folder,
      originalFileName: parsed.data.fileName,
      fileSizeBytes: parsed.data.fileSizeBytes,
      contentType: parsed.data.contentType,
      assetType: presigned.assetType,
      bucketName: presigned.bucketName,
      assetId,
    },
  });

  return {
    ...presigned,
    assetId,
    quotaBytes,
    usedBytesAfterUpload: usedBytes + parsed.data.fileSizeBytes,
  };
}

export async function confirmMediaUpload(rawInput: unknown, actor: AdminUser) {
  const input = ConfirmMediaUploadSchema.parse(rawInput);
  const r2Config = readR2EnvConfig();
  if (!r2Config.ok) {
    throw new MediaServiceError(
      503,
      'R2_NOT_CONFIGURED',
      `Không thể xác minh HeadObject khi thiếu cấu hình Cloudflare R2 (${r2Config.missing.join(', ')}).`,
      { missingVars: r2Config.missing },
    );
  }

  const normalizedKey = input.storageKey.replace(/^\/(?:audio|media)\//u, '').replace(/^\/+/u, '');
  const head = await headR2Object(normalizedKey, r2Config.config);
  const pool = getAdminPool();

  if (!head.exists) {
    await pool
      .query(
        `UPDATE assets
            SET upload_status = 'missing',
                updated_at = now()
          WHERE ($1::uuid IS NOT NULL AND id = $1)
             OR storage_path = $2
             OR storage_path = $3`,
        [input.assetId ?? null, `/audio/${normalizedKey}`, `/media/${normalizedKey}`],
      )
      .catch(() => undefined);

    await recordAdminAuditLog({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'MARK_MEDIA_MISSING',
      targetType: 'media_asset',
      targetId: normalizedKey,
      metadata: { reason: head.reason ?? 'OBJECT_NOT_FOUND', assetId: input.assetId ?? null },
    }).catch(() => undefined);

    throw new MediaServiceError(
      404,
      'R2_OBJECT_NOT_FOUND',
      `File "${normalizedKey}" chưa tồn tại trên Cloudflare R2 (HeadObject trả 404). Tuyệt đối không đánh dấu verified.`,
    );
  }

  const resolvedAssetType = inferAssetTypeFromMimeOrPath(head.contentType, normalizedKey);
  const rule = Object.values(MEDIA_MIME_RULES).find((r) => r.assetType === resolvedAssetType);
  if (head.contentType && MEDIA_MIME_RULES[head.contentType] === undefined) {
    throw new MediaServiceError(
      422,
      'UNSUPPORTED_MIME_TYPE',
      `MIME trên R2 (${head.contentType}) không nằm trong danh sách cho phép.`,
    );
  }
  if (rule && head.contentLength > rule.maxBytes) {
    throw new MediaServiceError(
      422,
      'FILE_TOO_LARGE',
      `File trên R2 (${head.contentLength} bytes) vượt giới hạn tối đa.`,
    );
  }

  const storagePath = buildStoragePathFromKey(normalizedKey, resolvedAssetType);
  const checksum = input.sha256Checksum ?? head.eTag ?? null;

  const res = await pool.query<{
    id: string;
    asset_type: MediaAssetDbType;
    storage_path: string;
    file_size_bytes: number | null;
    duration_seconds: number | null;
    mime_type: string | null;
    upload_status: MediaUploadStatus;
    sha256_checksum: string | null;
    uploaded_by: string | null;
    original_filename: string | null;
    verified_at: Date | string | null;
    created_at: Date | string;
    updated_at: Date | string;
  }>(
    `INSERT INTO assets (
       asset_type,
       storage_path,
       file_size_bytes,
       mime_type,
       upload_status,
       sha256_checksum,
       uploaded_by,
       original_filename,
       verified_at
     ) VALUES ($1, $2, $3, $4, 'verified', $5, $6, $7, now())
     ON CONFLICT (storage_path) DO UPDATE
     SET asset_type = EXCLUDED.asset_type,
         file_size_bytes = EXCLUDED.file_size_bytes,
         mime_type = COALESCE(EXCLUDED.mime_type, assets.mime_type),
         upload_status = 'verified',
         sha256_checksum = COALESCE(EXCLUDED.sha256_checksum, assets.sha256_checksum),
         uploaded_by = COALESCE(assets.uploaded_by, EXCLUDED.uploaded_by),
         original_filename = COALESCE(EXCLUDED.original_filename, assets.original_filename),
         verified_at = now(),
         updated_at = now()
     RETURNING id, asset_type, storage_path, file_size_bytes, duration_seconds, mime_type,
               upload_status, sha256_checksum, uploaded_by, original_filename, verified_at,
               created_at, updated_at`,
    [
      resolvedAssetType,
      storagePath,
      head.contentLength,
      head.contentType ?? rule?.contentType ?? null,
      checksum,
      actor.email,
      input.originalFilename ?? normalizedKey.split('/').pop() ?? normalizedKey,
    ],
  );

  const row = res.rows[0]!;
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CONFIRM_MEDIA_UPLOAD',
    targetType: 'assets',
    targetId: row.id,
    metadata: {
      storageKey: normalizedKey,
      storagePath: row.storage_path,
      contentLength: head.contentLength,
      contentType: row.mime_type,
      checksum,
    },
  });

  const { NEXT_PUBLIC_STUDENT_WEB_URL } = getAdminEnv();
  return {
    id: row.id,
    assetType: row.asset_type,
    storagePath: row.storage_path,
    storageKey: normalizedKey,
    fileSizeBytes: Number(row.file_size_bytes ?? 0),
    durationSeconds: row.duration_seconds,
    mimeType: row.mime_type,
    uploadStatus: row.upload_status,
    sha256Checksum: row.sha256_checksum,
    uploadedBy: row.uploaded_by,
    originalFilename: row.original_filename,
    verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    previewUrl: buildMediaPreviewUrl(row.storage_path, r2Config.config, NEXT_PUBLIC_STUDENT_WEB_URL),
    referenceCount: 0,
    references: [],
    isOrphan: true,
  } satisfies MediaAssetItem;
}

export async function listMediaVault(filters?: {
  type?: string;
  status?: string;
  q?: string;
}): Promise<MediaVaultPayload> {
  const pool = getAdminPool();
  const { NEXT_PUBLIC_STUDENT_WEB_URL } = getAdminEnv();
  const r2Check = readR2EnvConfig();
  const previewConfig = r2Check.ok
    ? { audioStorageBaseUrl: r2Check.config.audioStorageBaseUrl }
    : { audioStorageBaseUrl: process.env.AUDIO_STORAGE_BASE_URL?.trim() ?? '' };

  const [assetsRes, stimuliRefsRes, draftRefsRes, lessonRefsRes, recentLogs] = await Promise.all([
    pool.query<{
      id: string;
      asset_type: MediaAssetDbType;
      storage_path: string;
      file_size_bytes: string | number | null;
      duration_seconds: number | null;
      mime_type: string | null;
      upload_status: MediaUploadStatus;
      sha256_checksum: string | null;
      uploaded_by: string | null;
      original_filename: string | null;
      verified_at: Date | string | null;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `SELECT id, asset_type, storage_path, file_size_bytes, duration_seconds, mime_type,
              upload_status, sha256_checksum, uploaded_by, original_filename, verified_at,
              created_at, updated_at
         FROM assets
        ORDER BY created_at DESC`,
    ),
    pool.query<{ asset_id: string; stimulus_id: string; exam_slug: string; section_title: string }>(
      `SELECT st.asset_id, st.id AS stimulus_id, e.slug AS exam_slug, sc.title AS section_title
         FROM stimuli st
         JOIN sections sc ON sc.id = st.section_id
         JOIN exam_versions ev ON ev.id = sc.version_id
         JOIN exams e ON e.id = ev.exam_id
        WHERE st.asset_id IS NOT NULL`,
    ),
    pool.query<{ id: string; slug: string; title: string; payload_text: string }>(
      `SELECT id, slug, title, payload::text AS payload_text FROM admin_exam_drafts`,
    ),
    pool.query<{ audio_asset_id: string; id: string; slug: string; lesson_type: string }>(
      `SELECT audio_asset_id, id, slug, lesson_type
         FROM learning_lessons
        WHERE audio_asset_id IS NOT NULL`,
    ),
    listAdminAuditLogs(40),
  ]);

  const refMap = new Map<string, MediaReferenceInfo[]>();
  for (const sRef of stimuliRefsRes.rows) {
    const list = refMap.get(sRef.asset_id) ?? [];
    list.push({
      kind: 'stimulus',
      id: sRef.stimulus_id,
      label: `${sRef.exam_slug} · ${sRef.section_title}`,
    });
    refMap.set(sRef.asset_id, list);
  }
  for (const lRef of lessonRefsRes.rows) {
    const list = refMap.get(lRef.audio_asset_id) ?? [];
    list.push({
      kind: 'exam_draft',
      id: lRef.id,
      label: `Bài học (${lRef.lesson_type}): ${lRef.slug}`,
    });
    refMap.set(lRef.audio_asset_id, list);
  }

  const allItems: MediaAssetItem[] = assetsRes.rows.map((row) => {
    const cleanKey = row.storage_path.replace(/^\/(?:audio|media)\//u, '').replace(/^\/+/u, '');
    const refs = [...(refMap.get(row.id) ?? [])];
    for (const draft of draftRefsRes.rows) {
      if (draft.payload_text.includes(row.storage_path) || (cleanKey && draft.payload_text.includes(cleanKey))) {
        refs.push({
          kind: 'exam_draft',
          id: draft.id,
          label: `Bản nháp: ${draft.slug}`,
        });
      }
    }

    return {
      id: row.id,
      assetType: row.asset_type,
      storagePath: row.storage_path,
      storageKey: cleanKey,
      fileSizeBytes: Number(row.file_size_bytes ?? 0),
      durationSeconds: row.duration_seconds,
      mimeType: row.mime_type,
      uploadStatus: row.upload_status,
      sha256Checksum: row.sha256_checksum,
      uploadedBy: row.uploaded_by,
      originalFilename: row.original_filename,
      verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      previewUrl: buildMediaPreviewUrl(row.storage_path, previewConfig, NEXT_PUBLIC_STUDENT_WEB_URL),
      referenceCount: refs.length,
      references: refs,
      isOrphan: refs.length === 0,
    };
  });

  const quotaBytes = readR2StorageQuotaBytes();
  let usedBytes = 0;
  let verifiedCount = 0;
  let pendingCount = 0;
  let missingOrFailedCount = 0;
  let orphanCount = 0;
  const byType = {
    audio: { count: 0, bytes: 0 },
    image: { count: 0, bytes: 0 },
    documentPdf: { count: 0, bytes: 0 },
  };

  for (const item of allItems) {
    if (item.uploadStatus !== 'missing') usedBytes += item.fileSizeBytes;
    if (item.uploadStatus === 'verified') verifiedCount += 1;
    if (item.uploadStatus === 'pending') pendingCount += 1;
    if (item.uploadStatus === 'missing' || item.uploadStatus === 'failed') missingOrFailedCount += 1;
    if (item.isOrphan) orphanCount += 1;

    if (item.assetType === 'audio_mp3') {
      byType.audio.count += 1;
      byType.audio.bytes += item.fileSizeBytes;
    } else if (item.assetType === 'document_pdf') {
      byType.documentPdf.count += 1;
      byType.documentPdf.bytes += item.fileSizeBytes;
    } else {
      byType.image.count += 1;
      byType.image.bytes += item.fileSizeBytes;
    }
  }

  const qNeedle = filters?.q?.trim().toLowerCase() ?? '';
  const typeFilter = filters?.type ?? 'all';
  const statusFilter = filters?.status ?? 'all';

  const filteredItems = allItems.filter((item) => {
    if (typeFilter === 'audio' && item.assetType !== 'audio_mp3') return false;
    if (typeFilter === 'image' && !item.assetType.startsWith('image_')) return false;
    if (typeFilter === 'document_pdf' && item.assetType !== 'document_pdf') return false;
    if (statusFilter === 'orphan' && !item.isOrphan) return false;
    if (
      statusFilter !== 'all' &&
      statusFilter !== 'orphan' &&
      item.uploadStatus !== statusFilter
    ) {
      return false;
    }
    if (qNeedle) {
      return (
        item.storagePath.toLowerCase().includes(qNeedle) ||
        (item.originalFilename ?? '').toLowerCase().includes(qNeedle)
      );
    }
    return true;
  });

  const mediaActions = new Set([
    'PRESIGN_MEDIA_UPLOAD',
    'CONFIRM_MEDIA_UPLOAD',
    'DELETE_MEDIA_ASSET',
    'MARK_MEDIA_MISSING',
  ]);

  return {
    items: filteredItems,
    summary: {
      quotaBytes,
      usedBytes,
      usagePct: quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0,
      totalCount: allItems.length,
      verifiedCount,
      pendingCount,
      missingOrFailedCount,
      orphanCount,
      byType,
      r2Configured: r2Check.ok,
    },
    auditLogs: recentLogs.filter((l) => mediaActions.has(l.action)),
  };
}

export async function deleteMediaAsset(assetId: string, actor: AdminUser) {
  const pool = getAdminPool();
  const assetRes = await pool.query<{ id: string; storage_path: string; asset_type: MediaAssetDbType }>(
    `SELECT id, storage_path, asset_type FROM assets WHERE id = $1 LIMIT 1`,
    [assetId],
  );
  const asset = assetRes.rows[0];
  if (!asset) {
    throw new MediaServiceError(404, 'NOT_FOUND', 'Không tìm thấy tệp tài nguyên trong kho Media.');
  }

  const cleanKey = asset.storage_path.replace(/^\/(?:audio|media)\//u, '').replace(/^\/+/u, '');
  const [stimuliRefsRes, draftRefsRes, lessonRefsRes] = await Promise.all([
    pool.query<{ id: string; exam_slug: string; section_title: string }>(
      `SELECT st.id, e.slug AS exam_slug, sc.title AS section_title
         FROM stimuli st
         JOIN sections sc ON sc.id = st.section_id
         JOIN exam_versions ev ON ev.id = sc.version_id
         JOIN exams e ON e.id = ev.exam_id
        WHERE st.asset_id = $1`,
      [assetId],
    ),
    pool.query<{ id: string; slug: string; title: string }>(
      `SELECT id, slug, title
         FROM admin_exam_drafts
        WHERE payload::text ILIKE $1
           OR ($2::text <> '' AND payload::text ILIKE $2)`,
      [`%${asset.storage_path}%`, cleanKey ? `%${cleanKey}%` : ''],
    ),
    pool.query<{ id: string; slug: string; title: string }>(
      `SELECT id, slug, title
         FROM learning_lessons
        WHERE audio_asset_id = $1`,
      [assetId],
    ),
  ]);

  const references: MediaReferenceInfo[] = [
    ...stimuliRefsRes.rows.map((r) => ({
      kind: 'stimulus' as const,
      id: r.id,
      label: `${r.exam_slug} · ${r.section_title}`,
    })),
    ...draftRefsRes.rows.map((d) => ({
      kind: 'exam_draft' as const,
      id: d.id,
      label: `Bản nháp: ${d.slug}`,
    })),
    ...lessonRefsRes.rows.map((l) => ({
      kind: 'exam_draft' as const,
      id: l.id,
      label: `Bài học: ${l.slug}`,
    })),
  ];

  if (references.length > 0) {
    throw new MediaServiceError(
      409,
      'ASSET_IN_USE',
      `Không thể xóa tài nguyên "${asset.storage_path}" vì đang được ${references.length} đề thi/bản nháp tham chiếu (${references.map((r) => r.label).slice(0, 3).join(', ')}).`,
      { references },
    );
  }

  await pool.query(`DELETE FROM assets WHERE id = $1`, [assetId]);
  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_MEDIA_ASSET',
    targetType: 'assets',
    targetId: assetId,
    metadata: { storagePath: asset.storage_path, assetType: asset.asset_type },
  });

  return { ok: true, id: assetId, storagePath: asset.storage_path };
}
