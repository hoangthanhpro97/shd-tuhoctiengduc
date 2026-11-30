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
  OTP_PROVIDER: z.enum(['mock', 'zns', 'sms']).default('mock'),
});

export type ServerEnv = Omit<z.infer<typeof ServerEnvSchema>, 'WORKER_DATABASE_URL'> & {
  WORKER_DATABASE_URL: string;
};

let cached: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (!cached) {
    const parsed = ServerEnvSchema.parse({
      DATABASE_URL: process.env.DATABASE_URL,
      WORKER_DATABASE_URL: process.env.WORKER_DATABASE_URL,
      VISITOR_TOKEN_PEPPER: process.env.VISITOR_TOKEN_PEPPER ?? process.env.PHONE_HASH_PEPPER,
      NODE_ENV: process.env.NODE_ENV,
      OTP_PROVIDER: process.env.OTP_PROVIDER,
    });
    cached = {
      ...parsed,
      WORKER_DATABASE_URL: parsed.WORKER_DATABASE_URL ?? parsed.DATABASE_URL,
    };
  }
  return cached;
}
