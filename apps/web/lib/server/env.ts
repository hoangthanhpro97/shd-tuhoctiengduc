import 'server-only';
import { z } from 'zod';

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const ServerEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  WORKER_DATABASE_URL: optionalUrl,
  VISITOR_TOKEN_PEPPER: z.string().min(16).optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SHD_RUNTIME_STAGE: z.enum(['development', 'test', 'demo', 'production']).optional(),
  OTP_PROVIDER: z.enum(['mock', 'zns', 'sms']).default('mock'),
});

export type ServerEnv = Omit<z.infer<typeof ServerEnvSchema>, 'WORKER_DATABASE_URL'> & {
  WORKER_DATABASE_URL: string;
  runtimeStage: 'development' | 'test' | 'demo' | 'production';
};

let cached: ServerEnv | null = null;

export function resetServerEnvCacheForTests(): void {
  cached = null;
}

export function getServerEnv(): ServerEnv {
  if (!cached || process.env.NODE_ENV === 'test') {
    const nodeEnv =
      process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test'
        ? process.env.NODE_ENV
        : 'development';
    const rawStage = process.env.SHD_RUNTIME_STAGE?.trim();
    const runtimeStage: 'development' | 'test' | 'demo' | 'production' =
      rawStage === 'demo' || rawStage === 'development' || rawStage === 'test' || rawStage === 'production'
        ? rawStage
        : nodeEnv === 'production'
          ? 'production'
          : nodeEnv === 'test'
            ? 'test'
            : 'development';

    const pepper = process.env.VISITOR_TOKEN_PEPPER?.trim() || undefined;
    if (runtimeStage === 'production' && (!pepper || pepper.length < 32)) {
      throw new Error(
        'MISSING_VISITOR_TOKEN_PEPPER: A dedicated VISITOR_TOKEN_PEPPER (>= 32 chars) is required in production (no PHONE_HASH_PEPPER or dev fallback allowed).',
      );
    }

    const parsed = ServerEnvSchema.parse({
      DATABASE_URL: process.env.DATABASE_URL,
      WORKER_DATABASE_URL: process.env.WORKER_DATABASE_URL,
      VISITOR_TOKEN_PEPPER:
        runtimeStage === 'production'
          ? pepper
          : pepper ?? process.env.PHONE_HASH_PEPPER?.trim(),
      NODE_ENV: nodeEnv,
      SHD_RUNTIME_STAGE: runtimeStage,
      OTP_PROVIDER: process.env.OTP_PROVIDER,
    });
    const resolved: ServerEnv = {
      ...parsed,
      WORKER_DATABASE_URL: parsed.WORKER_DATABASE_URL ?? parsed.DATABASE_URL,
      runtimeStage,
    };
    if (nodeEnv !== 'test') {
      cached = resolved;
    }
    return resolved;
  }
  return cached;
}
