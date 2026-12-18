import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aggregateSkillAndSectionCompetency,
  buildStudentRecommendations,
  computeLearningStreak,
  formatActiveStudyDuration,
  type RawHubSectionScore,
} from '../lib/account/learning-analytics';

vi.mock('server-only', () => ({}));

const mockQuery = vi.fn();
vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({ query: mockQuery }),
}));

const mockGetVisitorTokenHash = vi.fn<() => string | null>();
const mockEnsureVisitor = vi.fn<() => Promise<string>>();
vi.mock('../lib/server/session', () => ({
  getVisitorTokenHash: () => mockGetVisitorTokenHash(),
  ensureVisitor: () => mockEnsureVisitor(),
}));

describe('WP-WEB-01 Learning Analytics & IDOR Boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetVisitorTokenHash.mockReturnValue(null);
    mockEnsureVisitor.mockResolvedValue('v'.repeat(64));
  });

  it('computes current & longest Asia/Ho_Chi_Minh learning streaks accurately', () => {
    const activeConsecutive = computeLearningStreak(
      ['2026-12-10', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-17'],
      '2026-12-17',
    );
    expect(activeConsecutive.studiedToday).toBe(true);
    expect(activeConsecutive.currentStreakDays).toBe(3);
    expect(activeConsecutive.longestStreakDays).toBe(3);
    expect(activeConsecutive.activeDaysLast7Days).toBe(3);
    expect(activeConsecutive.totalActiveDays).toBe(4);

    // Preserves active streak if user studied yesterday (grace for today before studying)
    const graceYesterday = computeLearningStreak(
      ['2026-12-14', '2026-12-15', '2026-12-16'],
      '2026-12-17',
    );
    expect(graceYesterday.studiedToday).toBe(false);
    expect(graceYesterday.currentStreakDays).toBe(3);
    expect(graceYesterday.longestStreakDays).toBe(3);

    // Breaks current streak when both today and yesterday had no activity
    const broken = computeLearningStreak(
      ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-15'],
      '2026-12-17',
    );
    expect(broken.currentStreakDays).toBe(0);
    expect(broken.longestStreakDays).toBe(3);

    expect(formatActiveStudyDuration(0)).toBe('0 phút');
    expect(formatActiveStudyDuration(540)).toBe('9 phút');
    expect(formatActiveStudyDuration(5400)).toBe('1,5 giờ');
  });

  it('separates Full Test vs Skill Practice competency and pinpoints weakest skill and Teil', () => {
    const rows: RawHubSectionScore[] = [
      {
        attemptId: 'att-full-1',
        examSlug: 'osd-b1-mock-01',
        examTitle: 'ÖSD B1 Modelltest 01',
        providerFormat: 'ÖSD',
        cefrLevel: 'B1',
        practiceKind: 'full_test',
        skillCode: 'Lesen',
        sectionId: 'sec-1',
        sourceSectionId: 'lesen-1',
        sectionOrder: 1,
        sectionTitle: 'Lesen Teil 1',
        score: 9,
        maxScore: 10,
        percentage: 90,
        cefrCode: 'B1',
        gradedAt: '2026-12-17T02:00:00Z',
      },
      {
        attemptId: 'att-full-1',
        examSlug: 'osd-b1-mock-01',
        examTitle: 'ÖSD B1 Modelltest 01',
        providerFormat: 'ÖSD',
        cefrLevel: 'B1',
        practiceKind: 'full_test',
        skillCode: 'Hoeren',
        sectionId: 'sec-2',
        sourceSectionId: 'hoeren-2',
        sectionOrder: 2,
        sectionTitle: 'Hören Teil 2',
        score: 3,
        maxScore: 10,
        percentage: 30,
        cefrCode: 'A2',
        gradedAt: '2026-12-17T02:00:00Z',
      },
      {
        attemptId: 'att-prac-1',
        examSlug: 'osd-b1-mock-02',
        examTitle: 'ÖSD B1 Modelltest 02',
        providerFormat: 'ÖSD',
        cefrLevel: 'B1',
        practiceKind: 'skill_practice',
        skillCode: 'Lesen',
        sectionId: 'sec-3',
        sourceSectionId: 'lesen-2',
        sectionOrder: 1,
        sectionTitle: 'Lesen Teil 2',
        score: 5,
        maxScore: 10,
        percentage: 50,
        cefrCode: 'A2',
        gradedAt: '2026-12-16T02:00:00Z',
      },
    ];

    const comp = aggregateSkillAndSectionCompetency(rows);
    expect(comp.fullTest.attemptsCount).toBe(1);
    expect(comp.skillPractice.attemptsCount).toBe(1);
    expect(comp.all.attemptsCount).toBe(2);
    expect(comp.all.weakestSkill?.skillCode).toBe('Hoeren');
    expect(comp.all.weakestSection?.sectionTitle).toBe('Hören Teil 2');
    expect(comp.skillPractice.weakestSkill?.skillCode).toBe('Lesen');

    const recs = buildStudentRecommendations({
      goal: {
        currentLevelCode: 'A2',
        targetLevelCode: 'B1',
        learningGoalCode: 'ausbildung',
        preferredExamStandardCode: 'oesd',
        expectedExamDate: '2027-06-01',
        goalUpdatedAt: null,
      },
      weakestSkill: comp.all.weakestSkill,
      weakestSection: comp.all.weakestSection,
      attemptedExamSlugs: ['osd-b1-mock-01'],
      publicExams: [
        { slug: 'osd-b1-mock-01', title: 'ÖSD B1 01', providerFormat: 'ÖSD', cefrLevel: 'B1' },
        { slug: 'osd-b1-mock-02', title: 'ÖSD B1 02', providerFormat: 'ÖSD', cefrLevel: 'B1' },
      ],
      hoerenExercises: [
        {
          slug: 'osd-b1-hoeren-2',
          title: 'Hören B1 Teil 2',
          level: 'B1',
          provider: 'ÖSD',
          teil: 'Teil 2',
          skill: 'Hoeren',
        },
      ],
      lesenExercises: [
        {
          slug: 'osd-b1-lesen-1',
          title: 'Lesen B1 Teil 1',
          level: 'B1',
          provider: 'ÖSD',
          teil: 'Teil 1',
          skill: 'Lesen',
        },
      ],
      diktatCatalog: [
        {
          slug: 'diktat-b1-alltag',
          title: 'Diktat B1 Alltag',
          level: 'B1',
          subtitle: 'Alltag',
          mode: 'diktat',
        },
      ],
    });

    expect(recs).toHaveLength(3);
    expect(recs[0]?.href).toBe('/luyen-nghe/osd-b1-hoeren-2');
    expect(recs[1]?.kind).toBe('diktat');
    expect(recs[2]?.href).toBe('/de-thi/osd-b1-mock-02');
  });

  it('rejects IDOR parameters, unexpected PATCH fields, and unauthorized consent revocations', async () => {
    const { GET: hubGet } = await import('../app/api/v1/account/learning-hub/route');
    const { GET: profileGet, PATCH: profilePatch } = await import(
      '../app/api/v1/account/profile/route'
    );
    const { GET: consentGet, POST: consentPost } = await import(
      '../app/api/v1/account/consents/route'
    );

    const badHubRes = await hubGet(
      new NextRequest('http://localhost:3000/api/v1/account/learning-hub?learnerId=00000000-0000-4000-8000-000000000001'),
    );
    expect(badHubRes.status).toBe(400);

    const badProfileRes = await profileGet(
      new NextRequest('http://localhost:3000/api/v1/account/profile?visitorId=123'),
    );
    expect(badProfileRes.status).toBe(400);

    const badConsentRes = await consentGet(
      new NextRequest('http://localhost:3000/api/v1/account/consents?learner_id=123'),
    );
    expect(badConsentRes.status).toBe(400);

    mockGetVisitorTokenHash.mockReturnValue('a'.repeat(64));
    const massAssignRes = await profilePatch(
      new NextRequest('http://localhost:3000/api/v1/account/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          targetLevelCode: 'B1',
          learnerId: '00000000-0000-4000-8000-000000000002',
        }),
      }),
    );
    expect(massAssignRes.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();

    mockGetVisitorTokenHash.mockReturnValue(null);
    const unauthRevokeRes = await consentPost(
      new NextRequest('http://localhost:3000/api/v1/account/consents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'revoke_career_consent' }),
      }),
    );
    expect(unauthRevokeRes.status).toBe(401);
  });
});
