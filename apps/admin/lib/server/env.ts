import 'server-only';
import { z } from 'zod';

const AdminEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  ADMIN_SESSION_SECRET: z.string().min(8),
  ALLOW_ADMIN_DEMO_LOGIN: z.boolean(),
  NEXT_PUBLIC_STUDENT_WEB_URL: z.string().url(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export type AdminEnv = z.infer<typeof AdminEnvSchema>;

let cachedEnv: AdminEnv | null = null;

export function getAdminEnv(): AdminEnv {
  if (!cachedEnv) {
    const nodeEnv = process.env.NODE_ENV;
    const allowDemo =
      nodeEnv !== 'production' || process.env.ALLOW_ADMIN_DEMO_LOGIN?.trim() === 'true';
    const signingKey =
      process.env.ADMIN_SESSION_SECRET?.trim() ||
      process.env.VISITOR_TOKEN_PEPPER?.trim() ||
      process.env.PHONE_HASH_PEPPER?.trim() ||
      'shd-admin-dev-key';

    cachedEnv = AdminEnvSchema.parse({
      DATABASE_URL: process.env.DATABASE_URL,
      ADMIN_SESSION_SECRET: signingKey,
      ALLOW_ADMIN_DEMO_LOGIN: allowDemo,
      NEXT_PUBLIC_STUDENT_WEB_URL:
        process.env.NEXT_PUBLIC_STUDENT_WEB_URL?.trim() || 'http://localhost:3000',
      NODE_ENV: nodeEnv,
    });
  }
  return cachedEnv;
}
