import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createPresignedAudioUpload,
  PresignAudioUploadSchema,
  readR2EnvConfig,
} from '../../../../../lib/media-presign';
import { recordAdminAuditLog } from '../../../../../lib/server/audit';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import { getAdminEnv } from '../../../../../lib/server/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'media:presign' });
  if (!access.ok) return access.response;

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = PresignAudioUploadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        {
          error: 'VALIDATION_FAILED',
          detail: parsed.error.issues[0]?.message ?? 'Dữ liệu file âm thanh không hợp lệ.',
        },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }

    const r2Config = readR2EnvConfig();
    if (!r2Config.ok) {
      return Response.json(
        {
          error: 'R2_NOT_CONFIGURED',
          missingVars: r2Config.missing,
          detail: `Thiếu cấu hình Cloudflare R2 (${r2Config.missing.join(', ')}). Vui lòng bổ sung vào .env hoặc Vercel Environment Variables (R2_S3_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).`,
        },
        { status: 503, headers: { 'cache-control': 'no-store' } },
      );
    }

    const { NEXT_PUBLIC_STUDENT_WEB_URL } = getAdminEnv();
    const result = await createPresignedAudioUpload(
      parsed.data,
      r2Config.config,
      NEXT_PUBLIC_STUDENT_WEB_URL,
    );

    await recordAdminAuditLog({
      actorEmail: access.user.email,
      actorRole: access.user.role,
      action: 'PRESIGN_MEDIA_UPLOAD',
      targetType: 'media_asset',
      targetId: result.storageKey,
      metadata: {
        folder: parsed.data.folder,
        originalFileName: parsed.data.fileName,
        fileSizeBytes: parsed.data.fileSizeBytes,
        contentType: parsed.data.contentType,
        bucketName: result.bucketName,
      },
    });

    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: 'Yêu cầu tạo URL upload không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tạo Presigned URL cho Cloudflare R2.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
