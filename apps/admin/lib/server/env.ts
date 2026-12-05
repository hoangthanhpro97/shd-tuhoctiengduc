import 'server-only';
import { z } from 'zod';

export type AdminRuntimeStage = 'development' | 'test' | 'demo' | 'production';

const AdminEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  ADMIN_SESSION_SECRET: z.string().min(8),
  ALLOW_ADMIN_DEMO_LOGIN: z.boolean(),
  SHD_DEMO_MODE: z.boolean(),
  SHD_RUNTIME_STAGE: z.enum(['development', 'test', 'demo', 'production']),
  NEXT_PUBLIC_STUDENT_WEB_URL: z.string().url(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export type AdminEnv = z.infer<typeof AdminEnvSchema> & {
  runtimeStage: AdminRuntimeStage;
  isDemoMode: boolean;
  demoConfigWarning: string | null;
};

const DEV_FALLBACK_SESSION_SECRET = 'shd-admin-dev-key';

let cachedEnv: AdminEnv | null = null;

function parseOptionalBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return undefined;
}

export function resetAdminEnvCacheForTests(): void {
  cachedEnv = null;
}

export function parseAdminEnv(rawEnv: Record<string, string | undefined>): AdminEnv {
  const nodeEnv =
    rawEnv.NODE_ENV === 'production' || rawEnv.NODE_ENV === 'test'
      ? rawEnv.NODE_ENV
      : 'development';

  const explicitStageRaw = rawEnv.SHD_RUNTIME_STAGE?.trim();
  const explicitAllowDemo = parseOptionalBoolean(rawEnv.ALLOW_ADMIN_DEMO_LOGIN);
  const explicitDemoMode = parseOptionalBoolean(rawEnv.SHD_DEMO_MODE);

  const explicitSigningKey =
    rawEnv.ADMIN_SESSION_SECRET?.trim() ||
    rawEnv.VISITOR_TOKEN_PEPPER?.trim() ||
    rawEnv.PHONE_HASH_PEPPER?.trim() ||
    '';

  if (explicitStageRaw === 'production') {
    if (explicitAllowDemo === true || explicitDemoMode === true) {
      throw new Error(
        'DEMO_MISCONFIGURED_IN_PRODUCTION: ALLOW_ADMIN_DEMO_LOGIN and SHD_DEMO_MODE must not be true when SHD_RUNTIME_STAGE=production.',
      );
    }
    if (explicitSigningKey.length < 16) {
      throw new Error(
        'MISSING_ADMIN_SESSION_SECRET: A real ADMIN_SESSION_SECRET (>= 16 chars) is required when SHD_RUNTIME_STAGE=production.',
      );
    }
  }

  let runtimeStage: AdminRuntimeStage;
  if (
    explicitStageRaw === 'development' ||
    explicitStageRaw === 'test' ||
    explicitStageRaw === 'demo' ||
    explicitStageRaw === 'production'
  ) {
    runtimeStage = explicitStageRaw;
  } else if (nodeEnv === 'test') {
    runtimeStage = 'test';
  } else if (nodeEnv === 'development') {
    runtimeStage = 'development';
  } else if (explicitAllowDemo === true || explicitDemoMode === true) {
    runtimeStage = 'demo';
  } else {
    runtimeStage = 'production';
  }

  const isDemoMode =
    runtimeStage === 'demo'
      ? true
      : runtimeStage === 'production'
        ? false
        : explicitDemoMode ?? true;

  const allowDemoLogin =
    runtimeStage === 'production'
      ? false
      : runtimeStage === 'demo'
        ? explicitAllowDemo ?? true
        : (explicitAllowDemo ?? true) && isDemoMode;

  let demoConfigWarning: string | null = null;
  if (
    nodeEnv === 'production' &&
    explicitStageRaw !== 'demo' &&
    (explicitAllowDemo === true || explicitDemoMode === true)
  ) {
    demoConfigWarning =
      'Chế độ Demo đang bật khi NODE_ENV=production mà chưa khai báo SHD_RUNTIME_STAGE=demo; tuyệt đối không dùng cấu hình này cho dữ liệu thật Production.';
  } else if (runtimeStage === 'production' && !explicitSigningKey) {
    demoConfigWarning =
      'Thiếu ADMIN_SESSION_SECRET trên môi trường production; hãy đặt SHD_RUNTIME_STAGE=production và cấu hình khóa bí mật riêng.';
  }

  const signingKey =
    explicitSigningKey || (runtimeStage === 'production' ? '' : DEV_FALLBACK_SESSION_SECRET);

  const parsed = AdminEnvSchema.parse({
    DATABASE_URL: rawEnv.DATABASE_URL,
    ADMIN_SESSION_SECRET: signingKey,
    ALLOW_ADMIN_DEMO_LOGIN: allowDemoLogin,
    SHD_DEMO_MODE: isDemoMode,
    SHD_RUNTIME_STAGE: runtimeStage,
    NEXT_PUBLIC_STUDENT_WEB_URL:
      rawEnv.NEXT_PUBLIC_STUDENT_WEB_URL?.trim() || 'http://localhost:3000',
    NODE_ENV: nodeEnv,
  });

  return {
    ...parsed,
    runtimeStage: parsed.SHD_RUNTIME_STAGE,
    isDemoMode: parsed.SHD_DEMO_MODE,
    demoConfigWarning,
  };
}

export function getAdminEnv(): AdminEnv {
  if (process.env.NODE_ENV === 'test') {
    return parseAdminEnv(process.env);
  }
  if (!cachedEnv) {
    cachedEnv = parseAdminEnv(process.env);
  }
  return cachedEnv;
}
