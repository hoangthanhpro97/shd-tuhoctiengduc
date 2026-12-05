import { redirect } from 'next/navigation';
import { DemoLoginClient } from '../../components/DemoLoginClient';
import { getServerAdminSession } from '../../lib/server/auth';
import { getAdminEnv } from '../../lib/server/env';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  const session = await getServerAdminSession();
  if (session) {
    redirect('/');
  }

  const env = getAdminEnv();
  return (
    <DemoLoginClient
      allowDemoLogin={env.ALLOW_ADMIN_DEMO_LOGIN}
      runtimeStage={env.runtimeStage}
      isDemoMode={env.isDemoMode}
      demoConfigWarning={env.demoConfigWarning}
    />
  );
}
