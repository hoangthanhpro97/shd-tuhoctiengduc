import 'server-only';
import { getAdminEnv } from './env';

export function getAdminShellConfig() {
  const env = getAdminEnv();
  return {
    allowDemoLogin: env.ALLOW_ADMIN_DEMO_LOGIN,
    studentWebUrl: env.NEXT_PUBLIC_STUDENT_WEB_URL,
  };
}
