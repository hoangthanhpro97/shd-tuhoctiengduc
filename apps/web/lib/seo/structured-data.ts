import {
  DEFAULT_OG_IMAGE,
  EXAM_TRADEMARK_DISCLAIMER,
  OSD_STABILITY_NOTE,
  SITE_DEFAULT_DESCRIPTION,
  SITE_NAME,
  getSiteUrl,
  toAbsoluteUrl,
} from './metadata';

export type JsonLdObject = Record<string, unknown>;

const FORBIDDEN_KEY_PATTERN =
  /^(serverGradingKeys|answer_key|answerKey|answerKeys|correctOption|correctOptions|correctAnswer|correctAnswers|acceptedAnswers|trapExplanation|trapExplanationVi|trap_explanation|lockedExplanation|lockedSolution|gradingKey|gradingKeys|solutionKey|answerHash|answer_hash)$/i;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    const isControl =
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127;
    out += isControl ? ' ' : input[i];
  }
  return out;
}

function sanitizePlainText(value: unknown, maxLength = 360): string {
  if (typeof value !== 'string') return '';
  const cleaned = stripControlChars(value).replace(/\s+/gu, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function stripForbiddenKeys(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      const cleaned = stripForbiddenKeys(item);
      if (cleaned !== undefined) out.push(cleaned);
    }
    return out;
  }

  const record = value as Record<string, unknown>;
  if (record.access === 'locked' || record.isLocked === true || record.isPublicPreview === false) {
    return undefined;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(record)) {
    if (FORBIDDEN_KEY_PATTERN.test(key)) continue;
    const cleaned = stripForbiddenKeys(entry);
    if (cleaned !== undefined) {
      sanitized[key] = cleaned;
    }
  }
  return sanitized;
}

/**
 * Serializes JSON-LD safely for inline <script type="application/ld+json">:
 * 1) Defense-in-depth removal of any forbidden answer-key or locked-explanation fields.
 * 2) Escapes `<`, `>`, `&`, U+2028, and U+2029 so embedded `</script>` cannot break out.
 */
export function serializeJsonLd(data: unknown): string {
  const safePayload = stripForbiddenKeys(data) ?? {};
  return JSON.stringify(safePayload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildProviderReference() {
  const siteUrl = getSiteUrl();
  return {
    '@type': 'EducationalOrganization',
    '@id': `${siteUrl}/#educational-organization`,
    name: SITE_NAME,
    url: siteUrl,
  };
}

export function buildOrganizationAndWebsiteJsonLd(): JsonLdObject {
  const siteUrl = getSiteUrl();
  const logoUrl = toAbsoluteUrl(DEFAULT_OG_IMAGE);
  const organizationId = `${siteUrl}/#organization`;
  const eduOrgId = `${siteUrl}/#educational-organization`;
  const websiteId = `${siteUrl}/#website`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organizationId,
        name: SITE_NAME,
        alternateName: 'SHD Education',
        url: siteUrl,
        logo: {
          '@type': 'ImageObject',
          url: logoUrl,
        },
        sameAs: ['https://shdeducation.vn'],
        areaServed: 'VN',
      },
      {
        '@type': 'EducationalOrganization',
        '@id': eduOrgId,
        name: SITE_NAME,
        url: siteUrl,
        logo: logoUrl,
        parentOrganization: { '@id': organizationId },
        description: sanitizePlainText(`${SITE_DEFAULT_DESCRIPTION} ${EXAM_TRADEMARK_DISCLAIMER}`, 520),
        areaServed: 'VN',
        availableLanguage: ['vi', 'de'],
        knowsAbout: [
          'ÖSD Zertifikat B1',
          'ÖSD Zertifikat B2',
          'Goethe-Zertifikat B1',
          'telc Deutsch',
          'Diktat B1',
          'SHD Kontext-Methode',
          'Tiếng Đức CEFR A1-B2',
        ],
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: siteUrl,
        name: SITE_NAME,
        inLanguage: 'vi-VN',
        publisher: { '@id': organizationId },
        description: SITE_DEFAULT_DESCRIPTION,
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${siteUrl}/de-thi?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export type BreadcrumbItem = {
  name: string;
  path: string;
};

export function buildBreadcrumbJsonLd(items: readonly BreadcrumbItem[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: sanitizePlainText(item.name, 140),
      item: toAbsoluteUrl(item.path),
    })),
  };
}

export type ExamQuizPreviewQuestionInput = {
  prompt: string;
  publicExplanation?: string | null;
};

export type ExamQuizSectionInput = {
  title: string;
  skill: string;
  questionCount: number;
  durationMinutes?: number;
  previewQuestions?: readonly ExamQuizPreviewQuestionInput[];
};

export type ExamQuizJsonLdInput = {
  path: string;
  title: string;
  description: string;
  providerName: string;
  cefrLevel: string;
  durationMinutes: number;
  questionCount: number;
  passPercentage?: number;
  keywords?: readonly string[];
  sections?: readonly ExamQuizSectionInput[];
};

export function buildExamQuizJsonLd(input: ExamQuizJsonLdInput): JsonLdObject {
  const url = toAbsoluteUrl(input.path);
  const minutes = Math.max(1, Math.round(Number(input.durationMinutes) || 60));
  const totalQuestions = Math.max(0, Math.round(Number(input.questionCount) || 0));
  const cefrLevel = sanitizePlainText(input.cefrLevel || 'B1', 16).toUpperCase();
  const providerName = sanitizePlainText(input.providerName, 60);

  const hasPart = (input.sections ?? []).slice(0, 6).map((section) => {
    const previewItems = (section.previewQuestions ?? [])
      .slice(0, 2)
      .map((question) => {
        const prompt = sanitizePlainText(question.prompt, 240);
        if (!prompt) return null;
        const openExplanation = sanitizePlainText(question.publicExplanation ?? '', 280);
        return {
          '@type': 'Question',
          name: prompt,
          ...(openExplanation
            ? {
                comment: {
                  '@type': 'Comment',
                  name: 'Giải thích mẫu công khai (SHD Kontext-Methode)',
                  text: openExplanation,
                },
              }
            : {}),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const sectionMinutes = section.durationMinutes
      ? Math.max(1, Math.round(section.durationMinutes))
      : undefined;

    return {
      '@type': 'LearningResource',
      name: sanitizePlainText(section.title, 160),
      learningResourceType: sanitizePlainText(section.skill, 40),
      isAccessibleForFree: true,
      ...(section.questionCount > 0 ? { numberOfQuestions: section.questionCount } : {}),
      ...(sectionMinutes ? { timeRequired: `PT${sectionMinutes}M` } : {}),
      ...(previewItems.length ? { hasPart: previewItems } : {}),
    };
  });

  const keywords = input.keywords?.length
    ? input.keywords
    : [
        `${providerName} ${cefrLevel}`,
        'ÖSD B1',
        'ÖSD B2',
        'Diktat B1',
        'SHD Kontext-Methode',
        'luyện thi tiếng Đức miễn phí',
        'Lesen',
        'Hören',
      ];

  return {
    '@context': 'https://schema.org',
    '@type': 'Quiz',
    '@id': `${url}#quiz`,
    name: sanitizePlainText(input.title, 180),
    description: sanitizePlainText(input.description, 420),
    url,
    inLanguage: ['de', 'vi'],
    isAccessibleForFree: true,
    educationalUse: 'practice',
    learningResourceType: 'Practice Exam',
    educationalLevel: `CEFR ${cefrLevel}`,
    timeRequired: `PT${minutes}M`,
    ...(totalQuestions > 0 ? { numberOfQuestions: totalQuestions } : {}),
    ...(input.passPercentage
      ? {
          assesses: sanitizePlainText(
            `Kỹ năng đọc hiểu (Lesen) và nghe hiểu (Hören) tiếng Đức trình độ ${cefrLevel}, mốc tham khảo ${input.passPercentage}%.`,
            240,
          ),
        }
      : {}),
    educationalAlignment: {
      '@type': 'AlignmentObject',
      alignmentType: 'educationalLevel',
      educationalFramework: 'CEFR',
      targetName: cefrLevel,
    },
    about: [
      { '@type': 'Thing', name: `${providerName} ${cefrLevel}` },
      { '@type': 'Thing', name: 'SHD Kontext-Methode' },
    ],
    keywords: keywords.map((item) => sanitizePlainText(item, 60)).filter(Boolean),
    provider: buildProviderReference(),
    ...(hasPart.length ? { hasPart } : {}),
  };
}

export type FaqItem = {
  question: string;
  answer: string;
};

export function buildFaqPageJsonLd(items: readonly FaqItem[]): JsonLdObject {
  const mainEntity = items
    .map((item) => {
      const question = sanitizePlainText(item.question, 220);
      const answer = sanitizePlainText(item.answer, 600);
      if (!question || !answer) return null;
      return {
        '@type': 'Question',
        name: question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: answer,
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity,
  };
}

export function buildProviderFaqs(
  provider: 'osd' | 'goethe' | 'telc',
  stats: { b1Count?: number; b2Count?: number } = {},
): FaqItem[] {
  const b1 = stats.b1Count ?? 0;
  const b2 = stats.b2Count ?? 0;

  if (provider === 'osd') {
    return [
      {
        question: 'Đề thi thử ÖSD B1 và ÖSD B2 trên SHD Tự học tiếng Đức có miễn phí không?',
        answer: `Có. Toàn bộ kho đề mô phỏng ÖSD Online-Test tại SHD (hiện có ${b1} đề B1 và ${b2} đề B2 đã xuất bản) đều miễn phí 100%, không thu phí đăng ký tài khoản và chấm điểm tự động phía máy chủ.`,
      },
      {
        question: 'Vì sao nhiều học viên chọn luyện và dự thi chứng chỉ ÖSD?',
        answer: `${OSD_STABILITY_NOTE} Bài thi ÖSD đánh giá thực tế khả năng sử dụng tiếng Đức qua các ngữ cảnh giao tiếp chuẩn Áo – Đức.`,
      },
      {
        question: 'Lời giải SHD Kontext-Methode trong đề ÖSD có điểm gì nổi bật?',
        answer:
          'Phương pháp SHD Kontext-Methode giúp người học định vị dẫn chứng trực tiếp trong bài đọc/audio, hiểu bẫy từ đồng nghĩa – ngữ pháp bằng tiếng Việt và ôn lại từ vựng trọng tâm theo ngữ cảnh thay vì học thuộc đáp án rời rạc.',
      },
      {
        question: 'SHD có phải là đơn vị tổ chức kỳ thi ÖSD chính thức không?',
        answer: `Không. ${EXAM_TRADEMARK_DISCLAIMER}`,
      },
    ];
  }

  if (provider === 'goethe') {
    return [
      {
        question: 'Kho đề Goethe-Zertifikat trên SHD gồm những trình độ nào?',
        answer: `Hiện nền tảng đang cung cấp ${b1} đề mô phỏng Goethe-Zertifikat B1${b2 > 0 ? ` và ${b2} đề B2` : ' (các bộ đề B2 đang được biên tập và hiệu đính)'} miễn phí cho hai kỹ năng Lesen và Hören.`,
      },
      {
        question: 'Làm bài Goethe Online-Test tại SHD có giải thích chi tiết bằng tiếng Việt không?',
        answer:
          'Có. Sau khi hoàn thành bài thi thử hoặc xem phần phân tích mở rộng, học viên được hướng dẫn đối chiếu dẫn chứng verbatim và bẫy tư duy theo phương pháp SHD Kontext-Methode.',
      },
      {
        question: 'Ngoài Goethe-Zertifikat, tôi có thể luyện thêm chứng chỉ nào tương đương?',
        answer: `${OSD_STABILITY_NOTE} Bạn có thể kết hợp luyện thêm kho đề ÖSD B1/B2 và Chép chính tả Diktat B1 ngay trên cùng một tài khoản SHD.`,
      },
      {
        question: 'SHD có liên kết trực thuộc Viện Goethe không?',
        answer: `Không. ${EXAM_TRADEMARK_DISCLAIMER}`,
      },
    ];
  }

  return [
    {
      question: 'Hiện trạng kỳ thi telc Deutsch và kho đề ôn luyện trên SHD như thế nào?',
      answer: `${OSD_STABILITY_NOTE} Lịch tổ chức và địa điểm thi telc Deutsch có thể thay đổi theo từng giai đoạn và đơn vị khảo thí; học viên nên theo dõi thông báo chính thức mới nhất, đồng thời kết hợp ôn luyện song song với kho đề ÖSD B1/B2 ổn định trên SHD.`,
    },
    {
      question: 'SHD đã có bao nhiêu bộ đề telc Deutsch?',
      answer:
        b1 + b2 > 0
          ? `Hiện có ${b1} đề telc B1 và ${b2} đề telc B2 đang mở luyện tập miễn phí.`
          : 'Các bộ đề mô phỏng telc Deutsch B1/B2 đang được biên tập và kiểm duyệt học thuật. Trong lúc chờ, bạn có thể luyện ngay kho đề ÖSD B1/B2, Goethe B1 và Diktat B1 miễn phí.',
    },
    {
      question: 'Làm sao để luyện nghe và tránh bẫy tư duy khi chuẩn bị thi B1/B2?',
      answer:
        'Bạn nên kết hợp luyện nghe chép chính tả Diktat B1 hằng ngày để tăng phản xạ âm thanh, sau đó làm đề mô phỏng có tính giờ và đọc kỹ giải thích theo phương pháp SHD Kontext-Methode.',
    },
    {
      question: 'SHD có phải đại diện ủy quyền của telc gGmbH không?',
      answer: `Không. ${EXAM_TRADEMARK_DISCLAIMER}`,
    },
  ];
}

export function buildExamDetailFaqs(input: {
  title: string;
  providerName: string;
  cefrLevel: string;
  durationMinutes: number;
  questionCount: number;
  passPercentage: number;
  testCount?: number;
}): FaqItem[] {
  const title = sanitizePlainText(input.title, 160);
  const providerName = sanitizePlainText(input.providerName, 60);
  const cefrLevel = sanitizePlainText(input.cefrLevel, 16).toUpperCase();
  const testCount = Math.max(1, input.testCount ?? 1);

  return [
    {
      question: `${title} gồm bao nhiêu câu hỏi và làm trong bao lâu?`,
      answer: `Bộ đề ${title} (${testCount} bài test theo cấu trúc ${providerName} ${cefrLevel}) tập trung vào hai kỹ năng Lesen và Hören, mỗi bài thi tiêu chuẩn có ${input.questionCount} câu với thời lượng tham khảo ${input.durationMinutes} phút và mốc đạt tham khảo ${input.passPercentage}%.`,
    },
    {
      question: 'Tôi có thể làm thử và xem giải thích SHD Kontext-Methode miễn phí không?',
      answer:
        'Có. Nền tảng SHD Tự học tiếng Đức miễn phí 100%. Bài làm được chấm điểm trên máy chủ ngay sau khi nộp để đảm bảo tính khách quan, kèm phần giải thích chi tiết theo phương pháp SHD Kontext-Methode.',
    },
    {
      question: 'Đáp án có hiển thị sẵn trước khi làm bài không?',
      answer:
        'Không. Đáp án chấm điểm được bảo mật hoàn toàn trên máy chủ và chỉ đối chiếu sau khi bạn hoàn tất nộp bài, giúp mô phỏng sát áp lực phòng thi thật.',
    },
    {
      question: `Đề thi ${providerName} trên SHD có phải đề chính thức của viện khảo thí không?`,
      answer: EXAM_TRADEMARK_DISCLAIMER,
    },
  ];
}

export type LearningResourceJsonLdInput = {
  path: string;
  title: string;
  description: string;
  resourceType?: 'LearningResource' | 'Course';
  learningResourceType: string;
  cefrLevel?: string;
  durationMinutes?: number;
  inLanguage?: string | readonly string[];
  keywords?: readonly string[];
  about?: readonly string[];
};

export function buildLearningResourceJsonLd(input: LearningResourceJsonLdInput): JsonLdObject {
  const url = toAbsoluteUrl(input.path);
  const schemaType = input.resourceType ?? 'LearningResource';
  const durationMinutes = input.durationMinutes
    ? Math.max(1, Math.round(input.durationMinutes))
    : undefined;

  return {
    '@context': 'https://schema.org',
    '@type': schemaType,
    '@id': `${url}#${schemaType.toLowerCase()}`,
    name: sanitizePlainText(input.title, 180),
    description: sanitizePlainText(input.description, 420),
    url,
    inLanguage: input.inLanguage ? [...(Array.isArray(input.inLanguage) ? input.inLanguage : [input.inLanguage])] : ['vi', 'de'],
    isAccessibleForFree: true,
    educationalUse: 'practice',
    ...(schemaType === 'LearningResource'
      ? { learningResourceType: sanitizePlainText(input.learningResourceType, 80) }
      : {}),
    ...(input.cefrLevel
      ? { educationalLevel: `CEFR ${sanitizePlainText(input.cefrLevel, 24).toUpperCase()}` }
      : {}),
    ...(durationMinutes ? { timeRequired: `PT${durationMinutes}M` } : {}),
    ...(input.keywords?.length
      ? { keywords: input.keywords.map((item) => sanitizePlainText(item, 60)).filter(Boolean) }
      : {}),
    ...(input.about?.length
      ? {
          about: input.about
            .map((name) => sanitizePlainText(name, 80))
            .filter(Boolean)
            .map((name) => ({ '@type': 'Thing', name })),
        }
      : {}),
    provider: buildProviderReference(),
  };
}
