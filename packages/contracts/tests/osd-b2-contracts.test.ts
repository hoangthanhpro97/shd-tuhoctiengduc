import { describe, expect, it } from 'vitest';
import {
  ExamPublicPayloadSchema,
  SubmitAttemptAnswerSchema,
  validateExamFixture,
} from '../src/index.js';

function createOsdB2Fixture() {
  const lesenAufgabe1Questions = Array.from({ length: 5 }, (_, index) => ({
    id: `B2_L_A1_Q${index + 1}`,
    order: index + 1,
    part: 1,
    prompt: `Zuordnung Text ${index + 1}`,
    taskType: 'matching',
    options: [
      { id: 'A', text: 'Überschrift A' },
      { id: 'B', text: 'Überschrift B' },
      { id: 'C', text: 'Überschrift C' },
      { id: 'D', text: 'Überschrift D' },
      { id: 'E', text: 'Überschrift E' },
    ],
    ...(index < 2 ? { publicExplanation: `Public explanation ${index + 1}` } : {}),
  }));

  const lesenAufgabe2Questions = Array.from({ length: 5 }, (_, index) => ({
    id: `B2_L_A2_Q${index + 1}`,
    order: index + 6,
    part: 2,
    prompt: `Multiple Choice ${index + 1}`,
    taskType: 'multiple_choice',
    options: [
      { id: 'A', text: 'Option A' },
      { id: 'B', text: 'Option B' },
      { id: 'C', text: 'Option C' },
    ],
  }));

  const lesenAufgabe3Questions = Array.from({ length: 20 }, (_, index) => ({
    id: `B2_L_A3_Q${index + 1}`,
    order: index + 11,
    part: 3,
    prompt: `Lücke ${index + 1}: Erfahr___`,
    taskType: 'fill_in_blank',
    displayMode: 'suffix' as const,
    maxLength: 3,
    exampleAnswer: 'ung',
  }));

  const lesenAufgabe4Questions = Array.from({ length: 10 }, (_, index) => ({
    id: `B2_L_A4_Q${index + 1}`,
    order: index + 31,
    part: 4,
    prompt: `Textlücke ${index + 1}`,
    taskType: 'fill_in_blank',
    displayMode: 'inline' as const,
    maxLength: 24,
  }));

  const hoerenAufgabe1Questions = Array.from({ length: 10 }, (_, index) => ({
    id: `B2_H_A1_Q${index + 1}`,
    order: index + 1,
    part: 1,
    prompt: `Notiz ${index + 1}`,
    taskType: 'fill_in_blank',
    displayMode: 'standard' as const,
    maxLength: 30,
    tableRowLabel: `Punkt ${index + 1}`,
    entityColumn: index % 2 === 0 ? 'Person 1' : 'Person 2',
    exampleAnswer: '18:45',
    ...(index < 2 ? { publicExplanation: `Hoeren preview ${index + 1}` } : {}),
  }));

  const hoerenAufgabe2Questions = [
    {
      id: 'B2_H_A2_Q1',
      order: 11,
      part: 2,
      prompt: 'Wählen Sie zwei richtige Aussagen aus.',
      taskType: 'multiple_select',
      options: [
        { id: 'A', text: 'Aussage A' },
        { id: 'B', text: 'Aussage B' },
        { id: 'C', text: 'Aussage C' },
        { id: 'D', text: 'Aussage D' },
      ],
    },
    {
      id: 'B2_H_A2_Q2',
      order: 12,
      part: 2,
      prompt: 'Wählen Sie zwei weitere Aussagen aus.',
      taskType: 'multiple_select',
      options: [
        { id: 'A', text: 'Aussage A' },
        { id: 'B', text: 'Aussage B' },
        { id: 'C', text: 'Aussage C' },
        { id: 'D', text: 'Aussage D' },
      ],
    },
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `B2_H_A2_Q${index + 3}`,
      order: index + 13,
      part: 2,
      prompt: `Radio Auswahl ${index + 1}`,
      taskType: 'multiple_choice',
      options: [
        { id: 'A', text: 'A' },
        { id: 'B', text: 'B' },
        { id: 'C', text: 'C' },
      ],
    })),
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `B2_H_A2_Q${index + 6}`,
      order: index + 16,
      part: 2,
      prompt: `Richtig oder Falsch ${index + 1}`,
      taskType: 'binary',
      options: [
        { id: 'R', text: 'Richtig' },
        { id: 'F', text: 'Falsch' },
      ],
    })),
  ];

  const keys = [
    ...lesenAufgabe1Questions.map((q) => ({
      questionId: q.id,
      correctOption: 'A',
      points: 1,
      citation: 'Abschnitt 1',
      trapExplanationVi: 'Giai thich A1',
      tags: ['Lesen-A1'],
    })),
    ...lesenAufgabe2Questions.map((q) => ({
      questionId: q.id,
      correctOption: 'B',
      points: 1,
      citation: 'Abschnitt 2',
      trapExplanationVi: 'Giai thich A2',
      tags: ['Lesen-A2'],
    })),
    ...lesenAufgabe3Questions.map((q) => ({
      questionId: q.id,
      correctOption: 'ung',
      normalizeRule: { trimWhitespace: true, caseInsensitive: true, trimHyphen: true },
      points: 0.25,
      citation: 'Wortbildung',
      trapExplanationVi: 'Hau to -ung',
      tags: ['Lesen-A3'],
    })),
    ...lesenAufgabe4Questions.map((q) => ({
      questionId: q.id,
      correctOption: 'pro',
      acceptedAnswers: ['im'],
      normalizeRule: { trimWhitespace: true, caseInsensitive: true },
      points: 0.5,
      citation: 'Kontext',
      trapExplanationVi: 'Gioi tu pro/im',
      tags: ['Lesen-A4'],
    })),
    ...hoerenAufgabe1Questions.map((q) => ({
      questionId: q.id,
      correctOption: '18:45',
      normalizeRule: { trimWhitespace: true, caseInsensitive: true, normalizeTimeOrNumber: true },
      points: 1,
      citation: 'Audio Teil 1',
      trapExplanationVi: 'Thoi gian 18:45',
      tags: ['Hoeren-A1'],
    })),
    ...hoerenAufgabe2Questions.slice(0, 2).map((q) => ({
      questionId: q.id,
      correctOption: 'A,C',
      points: 2,
      citation: 'Audio Teil 2',
      trapExplanationVi: 'Chon A va C',
      tags: ['Hoeren-A2'],
    })),
    ...hoerenAufgabe2Questions.slice(2, 5).map((q) => ({
      questionId: q.id,
      correctOption: 'A',
      points: 1,
      citation: 'Audio Teil 2',
      trapExplanationVi: 'Chon A',
      tags: ['Hoeren-A2'],
    })),
    ...hoerenAufgabe2Questions.slice(5).map((q) => ({
      questionId: q.id,
      correctOption: 'R',
      points: 1,
      citation: 'Audio Teil 2',
      trapExplanationVi: 'Richtig',
      tags: ['Hoeren-A2'],
    })),
  ];

  return {
    examMetadata: {
      examId: 'osd-b2-contract-test',
      slug: 'osd-b2-contract-test',
      title: 'ÖSD B2 Modelltest (Contract Suite)',
      cefrLevel: 'B2' as const,
      providerFormat: 'ÖSD B2',
      disclaimer: 'Test fixture only',
      totalDurationMinutes: 120,
      passPercentage: 60,
      scoringPolicy: {
        lesenMaxPoints: 20,
        hoerenMaxPoints: 20,
        minPassingScorePerSkill: 12,
      },
    },
    sections: [
      {
        sectionId: 'lesen-a1',
        skill: 'Lesen' as const,
        title: 'Lesen Aufgabe 1',
        durationMinutes: 25,
        totalQuestions: 5,
        stimulus: { type: 'text', content: 'Anzeigen A-E' },
        questions: lesenAufgabe1Questions,
      },
      {
        sectionId: 'lesen-a2',
        skill: 'Lesen' as const,
        title: 'Lesen Aufgabe 2',
        durationMinutes: 25,
        totalQuestions: 5,
        stimulus: { type: 'text', content: 'Sachtext' },
        questions: lesenAufgabe2Questions,
      },
      {
        sectionId: 'lesen-a3',
        skill: 'Lesen' as const,
        title: 'Lesen Aufgabe 3',
        durationMinutes: 20,
        totalQuestions: 20,
        stimulus: { type: 'text', content: 'Lückentext Suffix' },
        questions: lesenAufgabe3Questions,
      },
      {
        sectionId: 'lesen-a4',
        skill: 'Lesen' as const,
        title: 'Lesen Aufgabe 4',
        durationMinutes: 20,
        totalQuestions: 10,
        stimulus: { type: 'text', content: 'Lückentext Wörter' },
        questions: lesenAufgabe4Questions,
      },
      {
        sectionId: 'hoeren-a1',
        skill: 'Hoeren' as const,
        title: 'Hören Aufgabe 1',
        durationMinutes: 15,
        totalQuestions: 10,
        tableMatrix: {
          columns: ['Kategorie', 'Person 1', 'Person 2'],
          rows: [
            { label: 'Punkt 1-2', questionIds: ['B2_H_A1_Q1', 'B2_H_A1_Q2'] },
          ],
        },
        stimulus: {
          type: 'audio',
          audioUrl: '/audio/osd-b2/test-01-teil-1.mp3',
          audioIncludesRepetition: true,
        },
        questions: hoerenAufgabe1Questions,
      },
      {
        sectionId: 'hoeren-a2',
        skill: 'Hoeren' as const,
        title: 'Hören Aufgabe 2',
        durationMinutes: 15,
        totalQuestions: 8,
        stimulus: {
          type: 'audio',
          audioUrl: '/audio/osd-b2/test-01-teil-2.mp3',
          audioIncludesRepetition: false,
        },
        questions: hoerenAufgabe2Questions,
      },
    ],
    serverGradingKeys: keys,
  };
}

describe('ÖSD B2 contracts support', () => {
  it('validates a full 40-point ÖSD B2 fixture without leaking private grading keys', () => {
    const parsed = validateExamFixture(createOsdB2Fixture());
    const revalidatedPublic = ExamPublicPayloadSchema.parse(parsed.publicPayload);

    expect(revalidatedPublic.sections).toHaveLength(6);

    const lesenA3 = revalidatedPublic.sections[2]!;
    expect(lesenA3.questions).toHaveLength(20);
    expect(lesenA3.questions[0]?.questionType).toBe('fill_in_blank');
    expect(lesenA3.questions[0]?.options).toEqual([]);
    expect(lesenA3.questions[0]?.displayMode).toBe('suffix');
    expect(lesenA3.questions[0]?.maxLength).toBe(3);

    const hoerenA1 = revalidatedPublic.sections[4]!;
    expect(hoerenA1.tableMatrix?.columns).toEqual(['Kategorie', 'Person 1', 'Person 2']);
    expect(hoerenA1.stimulus?.audioIncludesRepetition).toBe(true);
    expect(hoerenA1.questions[0]?.tableRowLabel).toBe('Punkt 1');
    expect(hoerenA1.questions[0]?.entityColumn).toBe('Person 1');

    const serializedPublic = JSON.stringify(revalidatedPublic);
    expect(serializedPublic).not.toContain('correctOption');
    expect(serializedPublic).not.toContain('acceptedAnswers');
    expect(serializedPublic).not.toContain('normalizeRule');
    expect(serializedPublic).not.toContain('trapExplanationVi');
    expect(serializedPublic).not.toContain('citation');

    const suffixKey = parsed.serverPayload.keys.find((k) => k.questionId === 'B2_L_A3_Q1');
    const multiBlankKey = parsed.serverPayload.keys.find((k) => k.questionId === 'B2_L_A4_Q1');
    expect(suffixKey?.points).toBe(0.25);
    expect(suffixKey?.normalizeRule?.trimHyphen).toBe(true);
    expect(multiBlankKey?.points).toBe(0.5);
    expect(multiBlankKey?.acceptedAnswers).toEqual(['im']);
  });

  it('normalizes array and free-text answers in SubmitAttemptAnswerSchema', () => {
    expect(
      SubmitAttemptAnswerSchema.parse({ questionId: 'B2_H_A2_Q1', selectedOption: ['C', ' A '] }),
    ).toEqual({
      questionId: 'B2_H_A2_Q1',
      selectedOption: 'C,A',
    });

    expect(
      SubmitAttemptAnswerSchema.parse({ questionId: 'B2_H_A1_Q1', selectedOption: '18.45' }),
    ).toEqual({
      questionId: 'B2_H_A1_Q1',
      selectedOption: '18.45',
    });

    expect(
      SubmitAttemptAnswerSchema.parse({ questionId: 'B2_H_A1_Q1', selectedOption: null }),
    ).toEqual({
      questionId: 'B2_H_A1_Q1',
      selectedOption: null,
    });

    expect(() =>
      SubmitAttemptAnswerSchema.parse({ questionId: 'B2_H_A1_Q1', selectedOption: '' }),
    ).toThrow();
    expect(() =>
      SubmitAttemptAnswerSchema.parse({ questionId: 'B2_H_A1_Q1', selectedOption: 'x'.repeat(501) }),
    ).toThrow();
  });
});
