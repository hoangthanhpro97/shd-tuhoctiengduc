import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listPublishedCefrRoadmap,
  listPublishedDiktatCatalog,
  listPublishedSkillExercises,
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../lib/server/learning-content-service';

vi.mock('server-only', () => ({}));

const dbQuery = vi.fn();
vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({ query: dbQuery }),
}));

describe('@shd/web DB-synced Learning Lessons & Visibility Boundary (WP08 / M05)', () => {
  beforeEach(() => {
    dbQuery.mockReset();
  });

  it('exposes published DB lessons in display_order while strictly hiding draft and archived rows', async () => {
    dbQuery.mockResolvedValue({
      rows: [
        {
          slug: 'schreiben-db-published-first',
          lesson_type: 'schreiben',
          level_code: 'B2',
          exam_standard_code: 'osd_zb2',
          title: 'DB Published Schreiben First',
          summary: 'Xuất bản mới từ CMS',
          status: 'published',
          display_order: 1,
          payload: {
            examProvider: 'osd_zb2',
            part: 1,
            partLabel: 'Aufgabe 1',
            taskType: 'FORMAL_EMAIL',
            topic: 'Arbeit',
            durationSeconds: 1800,
            durationScope: 'MODULE',
            instructionDe: 'Schreiben Sie ein formelles E-Mail.',
            instructionVi: 'Viết email trang trọng.',
            bulletPoints: [],
            requirements: [],
            writingTarget: { approximateWords: 120, register: 'formal', textTypeLabel: 'E-Mail' },
            outline: [],
            modelAnswer: { textDe: 'Sehr geehrte Damen und Herren...', textVi: 'Kính gửi...' },
            redemittel: [],
          },
          updated_at: '2026-12-06T10:00:00.000Z',
        },
        {
          slug: 'schreiben-db-secret-draft',
          lesson_type: 'schreiben',
          level_code: 'B2',
          exam_standard_code: 'osd_zb2',
          title: 'LEAKED DRAFT SHOULD NEVER SHOW',
          summary: 'Nháp bí mật',
          status: 'draft',
          display_order: 2,
          payload: {
            examProvider: 'osd_zb2',
            instructionDe: 'Draft',
            modelAnswer: { textDe: 'Draft' },
          },
          updated_at: '2026-12-06T10:00:00.000Z',
        },
        {
          // Archived override hides static fixture slug if archived in DB!
          slug: 'goethe-b1-aufgabe-3-termin-verschieben',
          lesson_type: 'schreiben',
          level_code: 'B1',
          exam_standard_code: 'goethe_b1',
          title: 'Archived Writing',
          summary: 'Hidden',
          status: 'archived',
          display_order: 3,
          payload: {},
          updated_at: '2026-12-06T10:00:00.000Z',
        },
        {
          slug: 'sprechen-db-published-audio',
          lesson_type: 'sprechen',
          level_code: 'B1',
          exam_standard_code: 'goethe_b1',
          title: 'Sprechen R2 Audio Lesson',
          summary: 'Có audio mẫu R2',
          status: 'published',
          display_order: 2,
          payload: {
            examProvider: 'goethe_b1',
            part: 1,
            taskType: 'PLAN_DIALOG',
            topic: 'Reise',
            durationSeconds: 180,
            instructionDe: 'Planen Sie eine Reise.',
            instructionVi: 'Lập kế hoạch chuyến đi.',
            bulletPoints: ['Wann?'],
            redemittel: [],
            audioUrl: '/audio/osd-b1/test-01-teil-1.mp3',
          },
          updated_at: '2026-12-06T10:00:00.000Z',
        },
        {
          slug: 'shadowing-db-published-01',
          lesson_type: 'shadowing',
          level_code: 'B1',
          exam_standard_code: 'shd',
          title: 'Shadowing B1 Published Package',
          summary: 'Với timestamp',
          status: 'published',
          display_order: 1,
          payload: {
            subtitle: 'Shadowing mới',
            mode: 'shadowing',
            items: [
              {
                id: 'sh-1',
                textDe: 'Das ist ein Test.',
                textVi: 'Đây là bài thử.',
                audioUrl: '/audio/diktat/nam-001.mp3',
                startSec: 0,
                endSec: 2.5,
              },
            ],
          },
          updated_at: '2026-12-06T10:00:00.000Z',
        },
        {
          slug: 'lesen-db-published-01',
          lesson_type: 'lesen',
          level_code: 'B1',
          exam_standard_code: 'oesd',
          title: 'DB Published Lesen Skill',
          summary: 'Đọc độc lập',
          status: 'published',
          display_order: 1,
          payload: {
            provider: 'ÖSD',
            teil: 'Teil 1',
            topic: 'Kultur',
            durationMinutes: 15,
            description: 'Mô tả Lesen DB',
            content: 'Lesetext DB...',
          },
          updated_at: '2026-12-06T10:00:00.000Z',
        },
      ],
    });

    const writing = await listPublishedWritingTasks();
    expect(writing[0]?.slug).toBe('schreiben-db-published-first');
    expect(writing.some((w) => w.slug === 'schreiben-db-secret-draft')).toBe(false);
    expect(writing.some((w) => w.slug === 'goethe-b1-aufgabe-3-termin-verschieben')).toBe(false);

    const speaking = await listPublishedSpeakingTasks();
    const dbSpeaking = speaking.find((s) => s.slug === 'sprechen-db-published-audio');
    expect(dbSpeaking?.audioUrl).toBe('/audio/osd-b1/test-01-teil-1.mp3');

    const diktat = await listPublishedDiktatCatalog();
    expect(diktat[0]?.slug).toBe('shadowing-db-published-01');
    expect(diktat[0]?.mode).toBe('shadowing');

    const lesen = await listPublishedSkillExercises('Lesen');
    expect(lesen[0]?.slug).toBe('lesen-db-published-01');

    const roadmap = await listPublishedCefrRoadmap();
    const b1Items = roadmap.find((g) => g.level === 'B1')?.items ?? [];
    expect(b1Items.some((item) => item.slug === 'shadowing-db-published-01')).toBe(true);
    expect(b1Items.some((item) => item.slug === 'schreiben-db-secret-draft')).toBe(false);

    const { GET } = await import('../app/api/v1/learning/route');
    const apiRes = await GET(new Request('http://localhost:3000/api/v1/learning?type=schreiben'));
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers.get('cache-control')).toBe('no-store');
    const apiBody = (await apiRes.json()) as { items: Array<{ slug: string }> };
    expect(apiBody.items[0]?.slug).toBe('schreiben-db-published-first');
    expect(apiBody.items.some((i) => i.slug === 'schreiben-db-secret-draft')).toBe(false);
  });
});
