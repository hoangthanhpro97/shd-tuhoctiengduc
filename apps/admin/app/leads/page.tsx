import { LIFECYCLE_GROUP_VALUES, LIFECYCLE_TIER_VALUES } from '@shd/contracts';
import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { LeadsClient, type LeadsInitialFilters } from '../../components/LeadsClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { listAdminLeads } from '../../lib/server/leads-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function pickAllowed(value: string | undefined, allowed: readonly string[]): string {
  const normalized = value?.trim() ?? '';
  return allowed.includes(normalized) ? normalized : 'all';
}

export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    q?: string;
    tier?: string;
    lifecycleGroup?: string;
    consentStatus?: string;
    guardianStatus?: string;
    crmStatus?: string;
    pqlSegment?: string;
    channel?: string;
    utmCampaign?: string;
    triggerSlug?: string;
    source?: string;
    page?: string;
  }>;
}) {
  const { user, forbidden } = await requireAdminPageAccess('leads');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M08 · Lead Lifecycle" />
      </AdminShell>
    );
  }

  const sp = searchParams ? await searchParams : {};
  const q = sp.q?.trim() ?? '';
  const tier = pickAllowed(sp.tier, LIFECYCLE_TIER_VALUES);
  const lifecycleGroup = pickAllowed(sp.lifecycleGroup, LIFECYCLE_GROUP_VALUES);
  const consentStatus = pickAllowed(sp.consentStatus, ['granted', 'revoked', 'not_granted']);
  const guardianStatus = pickAllowed(sp.guardianStatus, [
    'approved',
    'pending',
    'rejected',
    'not_required',
  ]);
  const crmStatus = pickAllowed(sp.crmStatus, [
    'delivered',
    'synced',
    'queued',
    'pending',
    'failed',
    'blocked',
    'not_configured',
  ]);
  const pqlSegment = pickAllowed(sp.pqlSegment, [
    'b1_ready_ausbildung_18b',
    'skill_gap_intensive',
    'urgent_sprint_prep',
    'dropoff_teacher_guided',
    'general_nurture',
  ]);
  const channel = sp.channel?.trim() || 'all';
  const utmCampaign = sp.utmCampaign?.trim() || 'all';
  const triggerSlug = sp.triggerSlug?.trim() || 'all';
  const source: 'live' | 'demo' = sp.source === 'demo' ? 'demo' : 'live';
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);

  const leadsData = await listAdminLeads(user, {
    page,
    pageSize: 20,
    source,
    ...(q ? { q } : {}),
    ...(tier !== 'all' ? { tier } : {}),
    ...(lifecycleGroup !== 'all' ? { lifecycleGroup } : {}),
    ...(consentStatus !== 'all' ? { consentStatus } : {}),
    ...(guardianStatus !== 'all' ? { guardianStatus } : {}),
    ...(crmStatus !== 'all' ? { crmStatus } : {}),
    ...(pqlSegment !== 'all' ? { pqlSegment } : {}),
    ...(channel !== 'all' ? { channel } : {}),
    ...(utmCampaign !== 'all' ? { utmCampaign } : {}),
    ...(triggerSlug !== 'all' ? { triggerSlug } : {}),
  });

  const initialFilters: LeadsInitialFilters = {
    q,
    tier,
    lifecycleGroup,
    consentStatus,
    guardianStatus,
    crmStatus,
    pqlSegment,
    channel,
    utmCampaign,
    triggerSlug,
    source: leadsData.sourceMode,
  };

  return (
    <AdminShell user={user} {...shellConfig}>
      <LeadsClient initialData={leadsData} user={user} initialFilters={initialFilters} />
    </AdminShell>
  );
}
