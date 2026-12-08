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
const PRODUCTION_MIN_SESSION_SECRET_LENGTH = 32;
const DISALLOWED_PRODUCTION_SECRETS = new Set([
  DEV_FALLBACK_SESSION_SECRET,
  'shd-demo-pii-encryption-key',
  'development-only-visitor-pepper',
]);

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

  // Q07: Dedicated ADMIN_SESSION_SECRET only — never fall back to PII_ENCRYPTION_KEY,
  // DATABASE_URL, VISITOR_TOKEN_PEPPER, or PHONE_HASH_PEPPER.
  const dedicatedSessionSecret = rawEnv.ADMIN_SESSION_SECRET?.trim() ?? '';

  const validStages = new Set<AdminRuntimeStage>(['development', 'test', 'demo', 'production']);
  if (explicitStageRaw && !validStages.has(explicitStageRaw as AdminRuntimeStage)) {
    throw new Error(
      `INVALID_RUNTIME_STAGE: SHD_RUNTIME_STAGE="${explicitStageRaw}" is invalid (expected development | test | demo | production).`,
    );
  }

  // Q07: Never silently infer demo mode when NODE_ENV=production unless SHD_RUNTIME_STAGE=demo is explicit.
  let runtimeStage: AdminRuntimeStage;
  if (nodeEnv === 'production') {
    if (explicitStageRaw === 'demo') {
      runtimeStage = 'demo';
    } else if (explicitStageRaw === 'development' || explicitStageRaw === 'test') {
      throw new Error(
        `DEMO_MISCONFIGURED_IN_PRODUCTION: SHD_RUNTIME_STAGE="${explicitStageRaw}" is invalid when NODE_ENV=production.`,
      );
    } else {
      runtimeStage = 'production';
    }
  } else if (explicitStageRaw) {
    runtimeStage = explicitStageRaw as AdminRuntimeStage;
  } else if (nodeEnv === 'test') {
    runtimeStage = 'test';
  } else {
    runtimeStage = 'development';
  }

  if (runtimeStage === 'production') {
    if (explicitAllowDemo === true || explicitDemoMode === true) {
      throw new Error(
        'DEMO_MISCONFIGURED_IN_PRODUCTION: ALLOW_ADMIN_DEMO_LOGIN and SHD_DEMO_MODE must not be true in production (set SHD_RUNTIME_STAGE=demo on isolated demo deployments only).',
      );
    }
    if (
      dedicatedSessionSecret.length < PRODUCTION_MIN_SESSION_SECRET_LENGTH ||
      DISALLOWED_PRODUCTION_SECRETS.has(dedicatedSessionSecret)
    ) {
      throw new Error(
        `MISSING_ADMIN_SESSION_SECRET: A dedicated ADMIN_SESSION_SECRET (>= ${PRODUCTION_MIN_SESSION_SECRET_LENGTH} chars) is required in production; fallback secrets are forbidden.`,
      );
    }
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
  if (runtimeStage === 'demo' && nodeEnv === 'production' && dedicatedSessionSecret.length < 16) {
    demoConfigWarning =
      'Môi trường Demo (SHD_RUNTIME_STAGE=demo): nên đặt ADMIN_SESSION_SECRET tối thiểu 16-32 ký tự và tách DB riêng.';
  }

  const signingKey =
    dedicatedSessionSecret || (runtimeStage === 'production' ? '' : DEV_FALLBACK_SESSION_SECRET);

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
