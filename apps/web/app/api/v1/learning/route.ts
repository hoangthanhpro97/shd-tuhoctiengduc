import {
  listPublishedCefrRoadmap,
  listPublishedDiktatCatalog,
  listPublishedSkillExercises,
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../../../../lib/server/learning-content-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const type = sp.get('type')?.toLowerCase();

  if (type === 'schreiben') {
    return Response.json(
      { items: await listPublishedWritingTasks() },
      { headers: { 'cache-control': 'no-store' } },
    );
  }
  if (type === 'sprechen') {
    return Response.json(
      { items: await listPublishedSpeakingTasks() },
      { headers: { 'cache-control': 'no-store' } },
    );
  }
  if (type === 'diktat' || type === 'shadowing') {
    return Response.json(
      { items: await listPublishedDiktatCatalog() },
      { headers: { 'cache-control': 'no-store' } },
    );
  }
  if (type === 'roadmap') {
    return Response.json(
      { roadmap: await listPublishedCefrRoadmap() },
      { headers: { 'cache-control': 'no-store' } },
    );
  }

  const skill = sp.get('skill');
  if (skill !== 'Lesen' && skill !== 'Hoeren') {
    return Response.json({ items: [] }, { status: 400, headers: { 'cache-control': 'no-store' } });
  }
  return Response.json(
    { items: await listPublishedSkillExercises(skill) },
    { headers: { 'cache-control': 'no-store' } },
  );
}
