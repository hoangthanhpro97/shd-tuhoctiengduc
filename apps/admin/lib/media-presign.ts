import { resolve } from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

export type AllowedAudioFolder = (typeof ALLOWED_AUDIO_FOLDERS)[number];

export const MAX_AUDIO_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const DEFAULT_R2_BUCKET = 'shd-audio-tuhoctiengduc';
export const R2_AUDIO_CACHE_CONTROL = 'public, max-age=31536000, immutable';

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

export type PresignAudioUploadInput = z.infer<typeof PresignAudioUploadSchema>;

export interface R2EnvConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  audioStorageBaseUrl: string;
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

export function buildR2StorageKey(folder: AllowedAudioFolder, fileName: string): string {
  return `${folder}/${slugifyAudioFileName(fileName)}`;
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

export async function createPresignedAudioUpload(
  input: PresignAudioUploadInput,
  config: R2EnvConfig,
  studentWebUrl: string,
) {
  const storageKey = buildR2StorageKey(input.folder, input.fileName);
  const audioUrl = `/audio/${storageKey}`;
  const previewUrl = config.audioStorageBaseUrl
    ? `${config.audioStorageBaseUrl.replace(/\/+$/u, '')}/${storageKey}`
    : `${studentWebUrl.replace(/\/+$/u, '')}/api/v1/media/stream?path=${encodeURIComponent(audioUrl)}`;

  const s3Client = new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: storageKey,
    ContentType: 'audio/mpeg',
    CacheControl: R2_AUDIO_CACHE_CONTROL,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 600 });

  return {
    uploadUrl,
    storageKey,
    audioUrl,
    previewUrl,
    bucketName: config.bucketName,
    expiresInSeconds: 600,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': R2_AUDIO_CACHE_CONTROL,
    },
  };
}
