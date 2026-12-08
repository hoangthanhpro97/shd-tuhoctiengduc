import { describe, expect, it } from 'vitest';
import { evaluateAttemptUseCase, type GradingRepository, type GradingSnapshot } from '../src/index.js';

function createSnapshot(expiresAt = new Date('2026-11-04T00:00:00.000Z')): GradingSnapshot {
  return {
    attemptId: 'attempt-1',
    status: 'submitted',
    submissionType: 'manual',
    expiresAt,
    passingPercentage: 60,
    minPassingScorePerSkill: 6,
    levelCode: 'B1',
    sections: [
      {
        databaseSectionId: 'db-section-lesen',
        sectionId: 'section-lesen',
        skill: 'Lesen',
        sectionOrder: 1,
        maxScore: 10,
        questions: [
          {
            databaseQuestionId: 'db-q-1',
            questionId: 'q-1',
            sectionId: 'section-lesen',
            sourceSectionId: 'section-lesen',
            skill: 'Lesen',
            order: 1,
            part: 1,
            points: 5,
            selectedOption: null,
            correctOption: 'A',
          },
          {
            databaseQuestionId: 'db-q-2',
            questionId: 'q-2',
            sectionId: 'section-lesen',
            sourceSectionId: 'section-lesen',
            skill: 'Lesen',
            order: 2,
            part: 1,
            points: 5,
            selectedOption: null,
            correctOption: 'B',
          },
        ],
      },
      {
        databaseSectionId: 'db-section-hoeren',
        sectionId: 'section-hoeren',
        skill: 'Hoeren',
        sectionOrder: 2,
        maxScore: 10,
        questions: [
          {
            databaseQuestionId: 'db-q-3',
            questionId: 'q-3',
            sectionId: 'section-hoeren',
            sourceSectionId: 'section-hoeren',
            skill: 'Hoeren',
            order: 1,
            part: 1,
            points: 5,
            selectedOption: null,
            correctOption: 'C',
          },
          {
            databaseQuestionId: 'db-q-4',
            questionId: 'q-4',
            sectionId: 'section-hoeren',
            sourceSectionId: 'section-hoeren',
            skill: 'Hoeren',
            order: 2,
            part: 1,
            points: 5,
            selectedOption: null,
            correctOption: 'A',
          },
        ],
      },
    ],
  };
}

function repository(snapshot: GradingSnapshot) {
  let persisted: unknown;
  const implementation: GradingRepository = {
    async loadGradingSnapshot() {
      return snapshot;
    },
    async persistGradingResult(_attemptId, record) {
      persisted = record;
    },
  };
  return { implementation, getPersisted: () => persisted };
}

const answers = (values: Record<string, string>) => ({
  attemptId: 'attempt-1',
  userAnswers: Object.entries(values).map(([questionId, selectedOption]) => ({ questionId, selectedOption })),
  timeSpentPerItem: Object.fromEntries(Object.keys(values).map((questionId) => [questionId, 10])),
});

describe('evaluateAttemptUseCase', () => {
  it('returns maximum score and passes all section thresholds', async () => {
    const repo = repository(createSnapshot());
    const result = await evaluateAttemptUseCase({
      payload: answers({ 'q-1': 'A', 'q-2': 'B', 'q-3': 'C', 'q-4': 'A' }),
      repository: repo.implementation,
      now: new Date('2026-11-03T23:00:00.000Z'),
    });

    expect(result.totalScore).toBe(20);
    expect(result.maxPossibleScore).toBe(20);
    expect(result.percentage).toBe(100);
    expect(result.isPassed).toBe(true);
    expect(result.sectionScores).toEqual([
      { sectionId: 'section-lesen', score: 10, maxScore: 10, percentage: 100 },
      { sectionId: 'section-hoeren', score: 10, maxScore: 10, percentage: 100 },
    ]);
  });

  it('returns zero score when every answer is wrong', async () => {
    const repo = repository(createSnapshot());
    const result = await evaluateAttemptUseCase({
      payload: answers({ 'q-1': 'B', 'q-2': 'A', 'q-3': 'A', 'q-4': 'B' }),
      repository: repo.implementation,
    });

    expect(result.totalScore).toBe(0);
    expect(result.percentage).toBe(0);
    expect(result.isPassed).toBe(false);
    expect(result.benchmarkStatusCode).toBe('not_pass');
  });

  it('marks a submission after the server expiry as timeout', async () => {
    const repo = repository(createSnapshot(new Date('2026-11-03T23:00:00.000Z')));
    const result = await evaluateAttemptUseCase({
      payload: answers({ 'q-1': 'A', 'q-2': 'B' }),
      repository: repo.implementation,
      now: new Date('2026-11-04T00:00:00.000Z'),
    });

    expect(result.submissionType).toBe('timeout');
    expect(result.totalScore).toBe(10);
    expect(result.sectionScores[1]).toEqual({ sectionId: 'section-hoeren', score: 0, maxScore: 10, percentage: 0 });
    expect(result.isPassed).toBe(false);
  });

  it('fails when one skill is below the per-skill threshold despite a passing total', async () => {
    const repo = repository(createSnapshot());
    const result = await evaluateAttemptUseCase({
      payload: answers({ 'q-1': 'A', 'q-2': 'B', 'q-3': 'C', 'q-4': 'B' }),
      repository: repo.implementation,
    });

    expect(result.percentage).toBe(75);
    expect(result.isPassed).toBe(false);
  });

  it('persists item and section scores without exposing keys in the public result', async () => {
    const repo = repository(createSnapshot());
    const result = await evaluateAttemptUseCase({
      payload: answers({ 'q-1': 'A', 'q-2': 'B', 'q-3': 'C', 'q-4': 'A' }),
      repository: repo.implementation,
    });
    const persisted = repo.getPersisted() as { itemScores: unknown[]; sectionScores: unknown[] };

    expect(persisted.itemScores).toHaveLength(4);
    expect(persisted.sectionScores).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain('correctOption');
    expect(JSON.stringify(result)).not.toContain('trapExplanationVi');
  });

  it('applies the passing threshold per skill when a skill spans multiple part-sections', async () => {
    const snapshot = createSnapshot();
    const lesen = snapshot.sections[0];
    snapshot.sections = [
      { ...lesen, questions: [lesen.questions[0]], maxScore: 5 },
      { ...lesen, sectionId: 'section-lesen-2', databaseSectionId: 'db-section-lesen-2', questions: [{ ...lesen.questions[1], sectionId: 'section-lesen-2' }], maxScore: 5 },
      snapshot.sections[1],
    ];
    const result = await evaluateAttemptUseCase({
      payload: answers({ 'q-1': 'A', 'q-2': 'B', 'q-3': 'C', 'q-4': 'A' }),
      repository: repository(snapshot).implementation,
    });
    expect(result.isPassed).toBe(true);
    expect(result.sectionScores).toHaveLength(3);
  });
});

function createOsdB2Snapshot(): GradingSnapshot {
  const lesenSuffixQuestions = Array.from({ length: 20 }, (_, index) => ({
    databaseQuestionId: `db-b2-s-${index + 1}`,
    questionId: `b2-s-${index + 1}`,
    sectionId: 'section-b2-lesen-a3',
    sourceSectionId: 'section-b2-lesen-a3',
    skill: 'Lesen',
    questionType: 'fill_in_blank',
    order: index + 1,
    part: 3,
    points: 0.25,
    selectedOption: null,
    correctOption: 'ung',
    normalizeRule: { trimWhitespace: true, caseInsensitive: true, trimHyphen: true },
  }));

  const lesenClozeQuestions = Array.from({ length: 10 }, (_, index) => ({
    databaseQuestionId: `db-b2-c-${index + 1}`,
    questionId: `b2-c-${index + 1}`,
    sectionId: 'section-b2-lesen-a4',
    sourceSectionId: 'section-b2-lesen-a4',
    skill: 'Lesen',
    questionType: 'fill_in_blank',
    order: index + 1,
    part: 4,
    points: 0.5,
    selectedOption: null,
    correctOption: 'pro',
    acceptedAnswers: ['im'],
    normalizeRule: { trimWhitespace: true, caseInsensitive: true },
  }));

  const lesenMcQuestions = Array.from({ length: 10 }, (_, index) => ({
    databaseQuestionId: `db-b2-mc-${index + 1}`,
    questionId: `b2-mc-${index + 1}`,
    sectionId: 'section-b2-lesen-a1',
    sourceSectionId: 'section-b2-lesen-a1',
    skill: 'Lesen',
    questionType: 'multiple_choice',
    order: index + 1,
    part: 1,
    points: 1,
    selectedOption: null,
    correctOption: 'A',
  }));

  const hoerenTimeQuestions = Array.from({ length: 6 }, (_, index) => ({
    databaseQuestionId: `db-b2-ht-${index + 1}`,
    questionId: `b2-ht-${index + 1}`,
    sectionId: 'section-b2-hoeren-a1',
    sourceSectionId: 'section-b2-hoeren-a1',
    skill: 'Hoeren',
    questionType: 'fill_in_blank',
    order: index + 1,
    part: 1,
    points: 2,
    selectedOption: null,
    correctOption: index === 5 ? '15,50 €' : '18:45',
    normalizeRule: { trimWhitespace: true, caseInsensitive: true, normalizeTimeOrNumber: true },
  }));

  const hoerenMultiSelectQuestions = Array.from({ length: 4 }, (_, index) => ({
    databaseQuestionId: `db-b2-hm-${index + 1}`,
    questionId: `b2-hm-${index + 1}`,
    sectionId: 'section-b2-hoeren-a2',
    sourceSectionId: 'section-b2-hoeren-a2',
    skill: 'Hoeren',
    questionType: 'multiple_select',
    order: index + 1,
    part: 2,
    points: 2,
    selectedOption: null,
    correctOption: 'A,C',
  }));

  return {
    attemptId: 'attempt-b2-1',
    status: 'submitted',
    submissionType: 'manual',
    expiresAt: new Date('2026-12-31T00:00:00.000Z'),
    passingPercentage: 60,
    minPassingScorePerSkill: 12,
    levelCode: 'B2',
    sections: [
      {
        databaseSectionId: 'db-b2-l1',
        sectionId: 'section-b2-lesen-a1',
        skill: 'Lesen',
        sectionOrder: 1,
        maxScore: 10,
        questions: lesenMcQuestions,
      },
      {
        databaseSectionId: 'db-b2-l3',
        sectionId: 'section-b2-lesen-a3',
        skill: 'Lesen',
        sectionOrder: 2,
        maxScore: 5,
        questions: lesenSuffixQuestions,
      },
      {
        databaseSectionId: 'db-b2-l4',
        sectionId: 'section-b2-lesen-a4',
        skill: 'Lesen',
        sectionOrder: 3,
        maxScore: 5,
        questions: lesenClozeQuestions,
      },
      {
        databaseSectionId: 'db-b2-h1',
        sectionId: 'section-b2-hoeren-a1',
        skill: 'Hoeren',
        sectionOrder: 4,
        maxScore: 12,
        questions: hoerenTimeQuestions,
      },
      {
        databaseSectionId: 'db-b2-h2',
        sectionId: 'section-b2-hoeren-a2',
        skill: 'Hoeren',
        sectionOrder: 5,
        maxScore: 8,
        questions: hoerenMultiSelectQuestions,
      },
    ],
  };
}

describe('evaluateAttemptUseCase - ÖSD B2 formats & decimal scoring', () => {
  it('matches fill_in_blank hyphens, time/number formatting, acceptedAnswers, and multiple_select sets', async () => {
    const repo = repository(createOsdB2Snapshot());
    const result = await evaluateAttemptUseCase({
      payload: {
        attemptId: 'attempt-b2-1',
        userAnswers: [
          { questionId: 'b2-s-1', selectedOption: ' -ung ' },
          { questionId: 'b2-s-2', selectedOption: 'UNG' },
          { questionId: 'b2-c-1', selectedOption: 'IM' },
          { questionId: 'b2-c-2', selectedOption: ' Pro ' },
          { questionId: 'b2-ht-1', selectedOption: '18.45' },
          { questionId: 'b2-ht-2', selectedOption: '18:45 Uhr' },
          { questionId: 'b2-ht-6', selectedOption: '15.50 Euro' },
          { questionId: 'b2-hm-1', selectedOption: 'C, A' },
          { questionId: 'b2-hm-2', selectedOption: 'A' },
          { questionId: 'b2-hm-3', selectedOption: 'A,C,D' },
        ],
        timeSpentPerItem: {},
      },
      repository: repo.implementation,
      now: new Date('2026-11-03T23:00:00.000Z'),
    });

    expect(result.sectionScores[1]?.score).toBe(0.5); // 2 * 0.25
    expect(result.sectionScores[2]?.score).toBe(1); // 2 * 0.5
    expect(result.sectionScores[3]?.score).toBe(6); // 3 * 2
    expect(result.sectionScores[4]?.score).toBe(2); // only b2-hm-1 exact set matches
    expect(result.totalScore).toBe(9.5);
    expect(result.maxPossibleScore).toBe(40);
    expect(result.benchmarkStatusCode).toBe('not_pass');
  });

  it('evaluates exact ÖSD B2 12/20 threshold boundary without floating-point drift', async () => {
    const passingAnswers: Record<string, string> = {};
    // Lesen: 10 MC (10đ) + 8 suffix * 0.25 (2đ) = 12.00đ
    for (let i = 1; i <= 10; i++) passingAnswers[`b2-mc-${i}`] = 'A';
    for (let i = 1; i <= 8; i++) passingAnswers[`b2-s-${i}`] = '-ung';
    // Hoeren: 6 * 2 (12đ) = 12.00đ
    for (let i = 1; i <= 5; i++) passingAnswers[`b2-ht-${i}`] = '18.45';
    passingAnswers['b2-ht-6'] = '15,50 €';

    const passRepo = repository(createOsdB2Snapshot());
    const passResult = await evaluateAttemptUseCase({
      payload: { ...answers(passingAnswers), attemptId: 'attempt-b2-1' },
      repository: passRepo.implementation,
      now: new Date('2026-11-03T23:00:00.000Z'),
    });

    expect(passResult.totalScore).toBe(24);
    expect(passResult.percentage).toBe(60);
    expect(passResult.isPassed).toBe(true);
    expect(passResult.benchmarkStatusCode).toBe('pass');

    // Lesen 11.75đ (7 suffix instead of 8) fails even with Hören 20/20
    const failAnswers = { ...passingAnswers };
    delete failAnswers['b2-s-8'];
    for (let i = 1; i <= 4; i++) failAnswers[`b2-hm-${i}`] = 'C, A';

    const failRepo = repository(createOsdB2Snapshot());
    const failResult = await evaluateAttemptUseCase({
      payload: { ...answers(failAnswers), attemptId: 'attempt-b2-1' },
      repository: failRepo.implementation,
      now: new Date('2026-11-03T23:00:00.000Z'),
    });

    expect(failResult.totalScore).toBe(31.75);
    expect(failResult.percentage).toBe(79.38);
    expect(failResult.isPassed).toBe(false);
    expect(failResult.cefrEstimateCode).toBe('unassessed');
    expect(failResult.cefrEstimateCode).not.toBe('A1');
    expect(failResult.cefrEstimateCode).not.toBe('A2');
  });

  it('never labels failing (30%) or near-passing (55%) B2 attempts as CEFR A1 or A2', async () => {
    // 14/40 = 35% -> not_pass
    const lowAnswers: Record<string, string> = {};
    for (let i = 1; i <= 10; i++) lowAnswers[`b2-mc-${i}`] = 'A'; // 10
    lowAnswers['b2-ht-1'] = '18.45'; // +2 = 12
    lowAnswers['b2-ht-2'] = '18.45'; // +2 = 14 (35%)

    const notPassResult = await evaluateAttemptUseCase({
      payload: { ...answers(lowAnswers), attemptId: 'attempt-b2-1' },
      repository: repository(createOsdB2Snapshot()).implementation,
    });
    expect(notPassResult.benchmarkStatusCode).toBe('not_pass');
    expect(notPassResult.cefrEstimateCode).toBe('unassessed');

    // 22/40 = 55% -> near_pass
    const nearAnswers = { ...lowAnswers };
    for (let i = 3; i <= 6; i++) {
      nearAnswers[`b2-ht-${i}`] = i === 6 ? '15,50 €' : '18.45'; // +8 = 22 (55%)
    }
    const nearPassResult = await evaluateAttemptUseCase({
      payload: { ...answers(nearAnswers), attemptId: 'attempt-b2-1' },
      repository: repository(createOsdB2Snapshot()).implementation,
    });
    expect(nearPassResult.percentage).toBe(55);
    expect(nearPassResult.benchmarkStatusCode).toBe('near_pass');
    expect(nearPassResult.cefrEstimateCode).toBe('unassessed');
  });
});
