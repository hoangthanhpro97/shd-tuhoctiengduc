import { resolve } from 'node:path';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { loadLocalEnv } from '@shd/db';
import { z } from 'zod';

export const ALLOWED_AUDIO_FOLDERS = [
  'osd-b1',
  'osd-b2',
  'goethe-b1',
  'diktat',
  'custom',
] as const;

export const ALLOWED_MEDIA_FOLDERS = [
  'osd-b1',
  'osd-b2',
  'goethe-b1',
  'diktat',
  'images',
  'documents',
  'custom',
] as const;

export type AllowedAudioFolder = (typeof ALLOWED_AUDIO_FOLDERS)[number];
export type AllowedMediaFolder = (typeof ALLOWED_MEDIA_FOLDERS)[number];

export type MediaAssetDbType =
  | 'audio_mp3'
  | 'image_png'
  | 'image_webp'
  | 'image_jpg'
  | 'document_pdf';

export interface MediaMimeRule {
  contentType: 'audio/mpeg' | 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  extensions: readonly string[];
  assetType: MediaAssetDbType;
  publicPrefix: '/audio' | '/media';
  maxBytes: number;
  cacheControl: string;
}

export const MAX_AUDIO_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const DEFAULT_R2_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
export const DEFAULT_R2_BUCKET = 'shd-audio-tuhoctiengduc';
export const R2_AUDIO_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const R2_ASSET_CACHE_CONTROL = 'public, max-age=86400';

export const MEDIA_MIME_RULES: Record<string, MediaMimeRule> = {
  'audio/mpeg': {
    contentType: 'audio/mpeg',
    extensions: ['.mp3'],
    assetType: 'audio_mp3',
    publicPrefix: '/audio',
    maxBytes: MAX_AUDIO_FILE_SIZE_BYTES,
    cacheControl: R2_AUDIO_CACHE_CONTROL,
  },
  'image/png': {
    contentType: 'image/png',
    extensions: ['.png'],
    assetType: 'image_png',
    publicPrefix: '/media',
    maxBytes: MAX_IMAGE_FILE_SIZE_BYTES,
    cacheControl: R2_ASSET_CACHE_CONTROL,
  },
  'image/jpeg': {
    contentType: 'image/jpeg',
    extensions: ['.jpg', '.jpeg'],
    assetType: 'image_jpg',
    publicPrefix: '/media',
    maxBytes: MAX_IMAGE_FILE_SIZE_BYTES,
    cacheControl: R2_ASSET_CACHE_CONTROL,
  },
  'image/webp': {
    contentType: 'image/webp',
    extensions: ['.webp'],
    assetType: 'image_webp',
    publicPrefix: '/media',
    maxBytes: MAX_IMAGE_FILE_SIZE_BYTES,
    cacheControl: R2_ASSET_CACHE_CONTROL,
  },
  'application/pdf': {
    contentType: 'application/pdf',
    extensions: ['.pdf'],
    assetType: 'document_pdf',
    publicPrefix: '/media',
    maxBytes: MAX_PDF_FILE_SIZE_BYTES,
    cacheControl: R2_ASSET_CACHE_CONTROL,
  },
};

export const PresignAudioUploadSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(5, 'Tên file không hợp lệ.')
      .max(180, 'Tên file tối đa 180 ký tự.')
      .refine((name) => !name.includes('..') && !name.includes('/') && !name.includes('\\'), {
        message: 'Tên file không được chứa ký tự điều hướng thư mục (.. / \\).',
      })
      .refine((name) => name.toLowerCase().endsWith('.mp3'), {
        message: 'Chỉ chấp nhận định dạng âm thanh .mp3.',
      }),
    contentType: z.literal('audio/mpeg', {
      message: 'Content-Type bắt buộc là audio/mpeg.',
    }),
    fileSizeBytes: z
      .number()
      .int('Dung lượng file phải là số nguyên byte.')
      .positive('Dung lượng file phải lớn hơn 0.')
      .max(MAX_AUDIO_FILE_SIZE_BYTES, 'Dung lượng file vượt quá giới hạn tối đa 25 MB.'),
    folder: z.enum(ALLOWED_AUDIO_FOLDERS).default('osd-b2'),
  })
  .strict();

export const PresignMediaUploadSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(5, 'Tên file không hợp lệ.')
      .max(180, 'Tên file tối đa 180 ký tự.')
      .refine((name) => !name.includes('..') && !name.includes('/') && !name.includes('\\'), {
        message: 'Tên file không được chứa ký tự điều hướng thư mục (.. / \\).',
      }),
    contentType: z.enum([
      'audio/mpeg',
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
    ], {
      message: 'MIME không được hỗ trợ (chỉ nhận MP3, PNG, JPG, WebP, PDF).',
    }),
    fileSizeBytes: z
      .number()
      .int('Dung lượng file phải là số nguyên byte.')
      .positive('Dung lượng file phải lớn hơn 0.'),
    folder: z.enum(ALLOWED_MEDIA_FOLDERS).default('osd-b2'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const rule = MEDIA_MIME_RULES[data.contentType];
    if (!rule) return;
    const lowerName = data.fileName.toLowerCase();
    if (!rule.extensions.some((ext) => lowerName.endsWith(ext))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fileName'],
        message: `Phần mở rộng của file không khớp với ${data.contentType} (chấp nhận ${rule.extensions.join(', ')}).`,
      });
    }
    if (data.fileSizeBytes > rule.maxBytes) {
      const maxMb = Math.round(rule.maxBytes / (1024 * 1024));
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fileSizeBytes'],
        message: `Dung lượng file vượt quá giới hạn tối đa ${maxMb} MB cho loại ${data.contentType}.`,
      });
    }
  });

export type PresignAudioUploadInput = z.infer<typeof PresignAudioUploadSchema>;
export type PresignMediaUploadInput = z.infer<typeof PresignMediaUploadSchema>;

export interface R2EnvConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  audioStorageBaseUrl: string;
}

export interface HeadR2ObjectResult {
  exists: boolean;
  contentLength: number;
  contentType: string | null;
  eTag: string | null;
  reason?: string;
}

export function slugifyMediaFileName(fileName: string, contentType: string): string {
  const rule = MEDIA_MIME_RULES[contentType];
  const matchedExt =
    rule?.extensions.find((ext) => fileName.toLowerCase().endsWith(ext)) ??
    (fileName.includes('.') ? `.${fileName.split('.').pop()?.toLowerCase() ?? 'bin'}` : '.mp3');
  const baseName = fileName.slice(0, Math.max(0, fileName.length - matchedExt.length));
  const normalized = baseName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  const canonicalExt = matchedExt === '.jpeg' ? '.jpg' : matchedExt;
  return `${normalized || 'media-asset'}${canonicalExt}`;
}

export function slugifyAudioFileName(fileName: string): string {
  const baseName = fileName.replace(/\.mp3$/iu, '');
  const normalized = baseName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return `${normalized || 'audio-track'}.mp3`;
}

export function buildR2StorageKey(folder: AllowedMediaFolder, fileName: string, contentType = 'audio/mpeg'): string {
  if (contentType === 'audio/mpeg') {
    return `${folder}/${slugifyAudioFileName(fileName)}`;
  }
  return `${folder}/${slugifyMediaFileName(fileName, contentType)}`;
}

export function readR2StorageQuotaBytes(): number {
  const raw = process.env.R2_STORAGE_QUOTA_BYTES?.trim();
  if (!raw) return DEFAULT_R2_QUOTA_BYTES;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_R2_QUOTA_BYTES;
  return Math.floor(parsed);
}

export function readR2EnvConfig():
  | { ok: true; config: R2EnvConfig }
  | { ok: false; missing: string[] } {
  if (!process.env.R2_S3_ENDPOINT || !process.env.R2_ACCESS_KEY_ID) {
    loadLocalEnv(process.cwd());
    loadLocalEnv(resolve(process.cwd(), '..', '..'));
  }

  const endpoint = process.env.R2_S3_ENDPOINT?.trim() ?? '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? '';
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || DEFAULT_R2_BUCKET;
  const audioStorageBaseUrl = process.env.AUDIO_STORAGE_BASE_URL?.trim() ?? '';

  const missing: string[] = [];
  if (!endpoint) missing.push('R2_S3_ENDPOINT');
  if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');

  if (missing.length > 0) {
    return { ok: false, missing };
  }

  return {
    ok: true,
    config: {
      endpoint,
      accessKeyId,
      secretAccessKey,
      bucketName,
      audioStorageBaseUrl,
    },
  };
}

function buildS3Client(config: R2EnvConfig): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export function buildMediaPreviewUrl(
  storagePath: string,
  config: Pick<R2EnvConfig, 'audioStorageBaseUrl'>,
  studentWebUrl: string,
): string {
  const cleanStorageKey = storagePath.replace(/^\/(?:audio|media)\//u, '').replace(/^\/+/u, '');
  if (config.audioStorageBaseUrl) {
    return `${config.audioStorageBaseUrl.replace(/\/+$/u, '')}/${cleanStorageKey}`;
  }
  if (storagePath.startsWith('/audio/')) {
    return `${studentWebUrl.replace(/\/+$/u, '')}/api/v1/media/stream?path=${encodeURIComponent(storagePath)}`;
  }
  return storagePath;
}

export async function createPresignedMediaUpload(
  input: PresignMediaUploadInput,
  config: R2EnvConfig,
  studentWebUrl: string,
) {
  const rule = MEDIA_MIME_RULES[input.contentType]!;
  const storageKey = buildR2StorageKey(input.folder, input.fileName, input.contentType);
  const storagePath = `${rule.publicPrefix}/${storageKey}`;
  const previewUrl = buildMediaPreviewUrl(storagePath, config, studentWebUrl);

  const s3Client = buildS3Client(config);
  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: storageKey,
    ContentType: rule.contentType,
    CacheControl: rule.cacheControl,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 600 });

  return {
    uploadUrl,
    storageKey,
    storagePath,
    audioUrl: storagePath,
    previewUrl,
    assetType: rule.assetType,
    bucketName: config.bucketName,
    expiresInSeconds: 600,
    headers: {
      'Content-Type': rule.contentType,
      'Cache-Control': rule.cacheControl,
    },
  };
}

export async function createPresignedAudioUpload(
  input: PresignAudioUploadInput,
  config: R2EnvConfig,
  studentWebUrl: string,
) {
  return createPresignedMediaUpload(input, config, studentWebUrl);
}

export async function headR2Object(
  storageKey: string,
  config: R2EnvConfig,
): Promise<HeadR2ObjectResult> {
  const normalizedKey = storageKey.replace(/^\/(?:audio|media)\//u, '').replace(/^\/+/u, '');
  const s3Client = buildS3Client(config);
  try {
    const head = await s3Client.send(
      new HeadObjectCommand({
        Bucket: config.bucketName,
        Key: normalizedKey,
      }),
    );
    return {
      exists: true,
      contentLength: Number(head.ContentLength ?? 0),
      contentType: head.ContentType ?? null,
      eTag: head.ETag ? head.ETag.replaceAll('"', '') : null,
    };
  } catch (err) {
    const meta = err as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
    if (
      meta?.name === 'NotFound' ||
      meta?.name === 'NoSuchKey' ||
      meta?.$metadata?.httpStatusCode === 404
    ) {
      return {
        exists: false,
        contentLength: 0,
        contentType: null,
        eTag: null,
        reason: 'OBJECT_NOT_FOUND',
      };
    }
    throw err;
  }
}
