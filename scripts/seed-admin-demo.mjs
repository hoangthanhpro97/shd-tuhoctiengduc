import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const ROOT_DIR = process.cwd();
const ENV_PATH = path.join(ROOT_DIR, '.env');

function loadEnv() {
  const parsed = {};
  if (fs.existsSync(ENV_PATH)) {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/u)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        const key = trimmed.slice(0, eq).trim();
        const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
        parsed[key] = val;
      }
    }
  }
  return { ...parsed, ...process.env };
}

function resolveSsl(connectionString) {
  try {
    const u = new URL(connectionString);
    const sslMode = u.searchParams.get('sslmode')?.toLowerCase();
    const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    if (sslMode === 'disable') return undefined;
    if (sslMode === 'verify-full' || sslMode === 'verify-ca') return { rejectUnauthorized: true };
    if (sslMode === 'require' || sslMode === 'prefer' || !isLocal || u.hostname.endsWith('.neon.tech')) {
      return { rejectUnauthorized: false };
    }
  } catch {
    if (/sslmode=(require|verify-ca|verify-full)/iu.test(connectionString)) {
      return { rejectUnauthorized: false };
    }
  }
  return undefined;
}

const DEFAULT_SITE_SETTINGS = [
  {
    key: 'top_announcement_bar',
    isActive: true,
    updatedBy: 'seed-admin-demo',
    value: {
      badgeEmoji: '✨',
      text: 'SHD Education khai giảng các lớp Tiếng Đức Cấp tốc & Tiêu chuẩn (A1 – B2) tại cơ sở Bình Thạnh & Online. Tặng kèm buổi học với Giáo viên bản ngữ!',
      ctaLabel: 'Xem lịch khai giảng',
      ctaHref: '/de-thi',
      backgroundColor: '#fef6ee',
      textColor: '#1e293b',
      accentColor: '#da2527',
    },
  },
  {
    key: 'floating_support_bar',
    isActive: true,
    updatedBy: 'seed-admin-demo',
    value: {
      showModules: true,
      showMessenger: true,
      showZalo: true,
      messengerHref: 'https://www.messenger.com',
      zaloHref: 'https://zalo.me',
      primaryLabel: 'Điểm & Review',
      primaryHref: '/de-thi',
      secondaryLabel: 'Du Học Nghề có Lương',
      secondaryHref: '#shd-consult',
      tertiaryLabel: 'Tốt Nghiệp ở Việt Nam Làm việc tại Đức',
      tertiaryHref: '/de-thi',
    },
  },
];

const DEMO_LEADS = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    fullName: 'Nguyễn Minh Quân',
    email: 'minhquan.nguyen@gmail.com',
    phonePlain: '0903418276',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Du học nghề Đức',
    examSlug: 'osd-b1-mock-01',
    lesenScore: 24,
    hoerenScore: 23,
    leadTier: 'hot',
    crmSyncStatus: 'synced',
    hoursAgo: 4,
    syncedHoursAgo: 3,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    fullName: 'Trần Thảo Vy',
    email: 'thaovy.tran@outlook.com',
    phonePlain: '0918562394',
    audienceType: 'student_under18',
    guardianStatus: 'approved',
    targetProgram: 'Du học nghề Đức',
    examSlug: 'goethe-b1-test-01',
    lesenScore: 21,
    hoerenScore: 19,
    leadTier: 'hot',
    crmSyncStatus: 'synced',
    hoursAgo: 8,
    syncedHoursAgo: 6,
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    fullName: 'Lê Hoàng Nam',
    email: 'hoangnam.le.work@gmail.com',
    phonePlain: '0987234150',
    audienceType: 'worker',
    guardianStatus: 'not_required',
    targetProgram: 'Chương trình §18b',
    examSlug: 'osd-b2-test-03',
    lesenScore: 5,
    hoerenScore: 9,
    leadTier: 'hot',
    crmSyncStatus: 'pending',
    hoursAgo: 10,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    fullName: 'Phạm Gia Hân',
    email: 'giahan.pham2008@gmail.com',
    phonePlain: '0389124765',
    audienceType: 'student_under18',
    guardianStatus: 'pending',
    targetProgram: 'Chứng chỉ B1/B2',
    examSlug: 'osd-b1-test-02',
    lesenScore: 17,
    hoerenScore: 18,
    leadTier: 'warm',
    crmSyncStatus: 'pending',
    hoursAgo: 14,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    fullName: 'Đỗ Đức Thịnh',
    email: 'thinh.do.eng@gmail.com',
    phonePlain: '0932674512',
    audienceType: 'worker',
    guardianStatus: 'not_required',
    targetProgram: 'Chương trình §18b',
    examSlug: 'b2-osd-mock-01',
    lesenScore: 4,
    hoerenScore: 4,
    leadTier: 'hot',
    crmSyncStatus: 'synced',
    hoursAgo: 18,
    syncedHoursAgo: 15,
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    fullName: 'Vũ Khánh Linh',
    email: 'khanhlinh.vu@ueh.edu.vn',
    phonePlain: '0974159283',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Lớp Cấp tốc',
    examSlug: 'goethe-b1-test-02',
    lesenScore: 15,
    hoerenScore: 14,
    leadTier: 'hot',
    crmSyncStatus: 'pending',
    hoursAgo: 22,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000007',
    fullName: 'Huỳnh Quốc Bảo',
    email: 'quocbao.huynh@gmail.com',
    phonePlain: '0909834112',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Du học nghề Đức',
    examSlug: 'osd-b1-test-03',
    lesenScore: 22,
    hoerenScore: 20,
    leadTier: 'hot',
    crmSyncStatus: 'pending',
    hoursAgo: 26,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000008',
    fullName: 'Bùi Ngọc Ánh',
    email: 'ngocanh.bui@gmail.com',
    phonePlain: '0865412908',
    audienceType: 'student_under18',
    guardianStatus: 'approved',
    targetProgram: 'Lớp Cấp tốc',
    examSlug: 'osd-b1-mock-01',
    lesenScore: 16,
    hoerenScore: 19,
    leadTier: 'warm',
    crmSyncStatus: 'synced',
    hoursAgo: 31,
    syncedHoursAgo: 28,
  },
  {
    id: '10000000-0000-4000-8000-000000000009',
    fullName: 'Trương Tuấn Kiệt',
    email: 'tuankiet.truong@gmail.com',
    phonePlain: '0773198402',
    audienceType: 'worker',
    guardianStatus: 'not_required',
    targetProgram: 'Chương trình §18b',
    examSlug: 'osd-b2-test-02',
    lesenScore: 3,
    hoerenScore: 5,
    leadTier: 'hot',
    crmSyncStatus: 'pending',
    hoursAgo: 36,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000010',
    fullName: 'Mai Phương Thảo',
    email: 'phuongthao.mai@gmail.com',
    phonePlain: '0946123890',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Chứng chỉ B1/B2',
    examSlug: 'goethe-b1-test-03',
    lesenScore: 26,
    hoerenScore: 25,
    leadTier: 'warm',
    crmSyncStatus: 'synced',
    hoursAgo: 42,
    syncedHoursAgo: 38,
  },
  {
    id: '10000000-0000-4000-8000-000000000011',
    fullName: 'Đặng Hải Đăng',
    email: 'haidang.dang09@gmail.com',
    phonePlain: '0356789124',
    audienceType: 'student_under18',
    guardianStatus: 'pending',
    targetProgram: 'Du học nghề Đức',
    examSlug: 'osd-b1-test-04',
    lesenScore: 14,
    hoerenScore: 13,
    leadTier: 'warm',
    crmSyncStatus: 'pending',
    hoursAgo: 49,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000012',
    fullName: 'Lý Mỹ Duyên',
    email: 'myduyen.ly@gmail.com',
    phonePlain: '0912045781',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Lớp Cấp tốc',
    examSlug: 'osd-b1-test-05',
    lesenScore: 19,
    hoerenScore: 18,
    leadTier: 'warm',
    crmSyncStatus: 'pending',
    hoursAgo: 55,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000013',
    fullName: 'Phan Thanh Tùng',
    email: 'thanhtung.phan@gmail.com',
    phonePlain: '0983019245',
    audienceType: 'worker',
    guardianStatus: 'not_required',
    targetProgram: 'Chương trình §18b',
    examSlug: 'osd-b2-test-04',
    lesenScore: 5,
    hoerenScore: 11,
    leadTier: 'hot',
    crmSyncStatus: 'synced',
    hoursAgo: 62,
    syncedHoursAgo: 60,
  },
  {
    id: '10000000-0000-4000-8000-000000000014',
    fullName: 'Võ Hoàng Yến',
    email: 'hoangyen.vo@gmail.com',
    phonePlain: '0908543219',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Chứng chỉ B1/B2',
    examSlug: 'goethe-b1-test-04',
    lesenScore: 20,
    hoerenScore: 17,
    leadTier: 'warm',
    crmSyncStatus: 'pending',
    hoursAgo: 70,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000015',
    fullName: 'Ngô Nhật Minh',
    email: 'nhatminh.ngo@gmail.com',
    phonePlain: '0394518720',
    audienceType: 'student_under18',
    guardianStatus: 'approved',
    targetProgram: 'Du học nghề Đức',
    examSlug: 'osd-b1-test-06',
    lesenScore: 18,
    hoerenScore: 21,
    leadTier: 'hot',
    crmSyncStatus: 'pending',
    hoursAgo: 80,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000016',
    fullName: 'Hoàng Thu Trang',
    email: 'thutrang.hoang@gmail.com',
    phonePlain: '0963781204',
    audienceType: 'university',
    guardianStatus: 'not_required',
    targetProgram: 'Chứng chỉ B1/B2',
    examSlug: 'goethe-b1-test-05',
    lesenScore: 12,
    hoerenScore: 11,
    leadTier: 'nurture',
    crmSyncStatus: 'pending',
    hoursAgo: 92,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000017',
    fullName: 'Dương Tấn Phát',
    email: 'tanphat.duong@gmail.com',
    phonePlain: '0708123495',
    audienceType: 'worker',
    guardianStatus: 'not_required',
    targetProgram: 'Lớp Cấp tốc',
    examSlug: 'osd-b1-test-07',
    lesenScore: 13,
    hoerenScore: 10,
    leadTier: 'nurture',
    crmSyncStatus: 'pending',
    hoursAgo: 108,
    syncedHoursAgo: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000018',
    fullName: 'Cao Ngọc Bích',
    email: 'ngocbich.cao@gmail.com',
    phonePlain: '0589234107',
    audienceType: 'student_under18',
    guardianStatus: 'pending',
    targetProgram: 'Chứng chỉ B1/B2',
    examSlug: 'osd-b1-test-08',
    lesenScore: 11,
    hoerenScore: 12,
    leadTier: 'nurture',
    crmSyncStatus: 'pending',
    hoursAgo: 120,
    syncedHoursAgo: null,
  },
];

const DEFAULT_GIFT_CODES = [
  {
    code: 'SHD-DEMO-2026',
    description: 'Mã trải nghiệm nền tảng Tự Học Tiếng Đức SHD 2026 (7 ngày Pro)',
    daysGranted: 7,
    maxUses: 500,
    expiresAt: '2027-12-31T23:59:59.000Z',
    isActive: true,
    createdBy: 'seed-admin-demo',
  },
  {
    code: 'SHD-EVENT-B1',
    description: 'Mã sự kiện luyện thi ÖSD & Goethe B1 dành cho học viên SHD',
    daysGranted: 14,
    maxUses: 200,
    expiresAt: '2027-06-30T23:59:59.000Z',
    isActive: true,
    createdBy: 'seed-admin-demo',
  },
  {
    code: 'SHD-EXPIRED',
    description: 'Mã mẫu hết hạn phục vụ kiểm thử luồng 410 Gone',
    daysGranted: 7,
    maxUses: 100,
    expiresAt: '2025-01-01T00:00:00.000Z',
    isActive: true,
    createdBy: 'seed-admin-demo',
  },
];

const DEMO_B2_DRAFT = {
  id: '20000000-0000-4000-8000-000000000001',
  examCode: 'osd-b2-cms-demo-01',
  slug: 'osd-b2-cms-demo-01',
  title: 'ÖSD B2 Modelltest CMS Demo 01 (Soạn thảo B2)',
  cefrLevel: 'B2',
  providerFormat: 'ÖSD',
  workflowStatus: 'draft',
  seoPublicQuestionOrders: [1, 2],
  createdBy: 'giangvien@shd.edu.vn',
  updatedBy: 'giangvien@shd.edu.vn',
  payload: {
    examMetadata: {
      examId: 'osd-b2-cms-demo-01',
      slug: 'osd-b2-cms-demo-01',
      title: 'ÖSD B2 Modelltest CMS Demo 01 (Soạn thảo B2)',
      cefrLevel: 'B2',
      providerFormat: 'ÖSD B2',
      disclaimer: 'Bản nháp mẫu ÖSD B2 phục vụ demo Trình soạn đề No-Code & Kiểm duyệt 4 bước.',
      totalDurationMinutes: 120,
      passPercentage: 60,
      scoringPolicy: {
        lesenMaxPoints: 2,
        hoerenMaxPoints: 1,
        minPassingScorePerSkill: 1,
      },
    },
    sections: [
      {
        sectionId: 'lesen-b2-cms-demo',
        skill: 'Lesen',
        title: 'Lesen – Phần đọc mẫu ÖSD B2 (MC & Fill-in-Blank)',
        durationMinutes: 90,
        totalQuestions: 4,
        stimulus: {
          type: 'text',
          title: 'Duale Ausbildung in Deutschland: Chancen für junge Fachkräfte',
          content:
            'Immer mehr Unternehmen in Deutschland bieten duale Ausbildungen an. Die Ausbildung dauert in der Regel drei Jahre. Viele Lernende arbeiten im Durchschnitt 38 bis 40 Stunden pro Woche und besuchen parallel die Berufsschule.',
        },
        questions: [
          {
            id: 'OSD_B2_CMS_DEMO_L_Q01',
            order: 1,
            part: 1,
            questionType: 'multiple_choice',
            prompt: 'Welche Aussage über die duale Ausbildung entspricht dem Text?',
            options: [
              { id: 'A', text: 'Sie verbindet betriebliche Praxis mit dem Besuch der Berufsschule.' },
              { id: 'B', text: 'Sie dauert höchstens ein halbes Jahr ohne Praxisphase.' },
              { id: 'C', text: 'Sie richtet sich ausschließlich an promovierte Akademiker.' },
            ],
            publicExplanation:
              'Câu 1 kiểm tra khả năng đọc hiểu ý chính: đoạn văn nêu rõ học viên vừa làm việc vừa học tại Berufsschule.',
          },
          {
            id: 'OSD_B2_CMS_DEMO_L_Q02',
            order: 2,
            part: 3,
            questionType: 'fill_in_blank',
            displayMode: 'suffix',
            maxLength: 3,
            exampleAnswer: 'ung',
            prompt: 'Ergänzen Sie das fehlende Wortende: Die Ausbild___ dauert meistens drei Jahre.',
            options: [],
            publicExplanation:
              'Hậu tố danh từ hóa chuẩn của "ausbilden" là "-ung" (die Ausbildung). Hệ thống hỗ trợ bỏ dấu gạch nối tự động.',
          },
          {
            id: 'OSD_B2_CMS_DEMO_L_Q03',
            order: 3,
            part: 4,
            questionType: 'fill_in_blank',
            displayMode: 'inline',
            maxLength: 20,
            prompt: 'Ergänzen Sie die passende Präposition: Viele Lernende arbeiten ___ Durchschnitt 40 Stunden.',
            options: [],
          },
          {
            id: 'OSD_B2_CMS_DEMO_L_Q04',
            order: 4,
            part: 4,
            questionType: 'fill_in_blank',
            displayMode: 'inline',
            maxLength: 15,
            prompt: 'Ergänzen Sie die Zahl: Eine duale Ausbildung dauert in der Regel ___ Jahre.',
            options: [],
          },
        ],
      },
      {
        sectionId: 'hoeren-b2-cms-demo',
        skill: 'Hoeren',
        title: 'Hören – Phần nghe mẫu ÖSD B2 (Multiple Select)',
        durationMinutes: 30,
        totalQuestions: 1,
        stimulus: {
          type: 'audio',
          title: 'Radiobeitrag: Erfolgreich Deutsch lernen im Berufsalltag',
          audioUrl: '/audio/osd-b2/test-01-teil-1.mp3',
          audioIncludesRepetition: true,
        },
        questions: [
          {
            id: 'OSD_B2_CMS_DEMO_H_Q01',
            order: 1,
            part: 2,
            questionType: 'multiple_select',
            prompt: 'Welche zwei Lernstrategien empfiehlt die Expertin besonders? (Chọn 2 đáp án)',
            options: [
              { id: 'A', text: 'Kurze Hörtexte täglich aktiv wiederholen' },
              { id: 'B', text: 'Grammatikregeln ausschließlich isoliert auswendig lernen' },
              { id: 'C', text: 'Fachbegriffe direkt im beruflichen Kontext anwenden' },
              { id: 'D', text: 'Vor der B2-Prüfung komplett auf das Sprechen verzichten' },
            ],
            publicExplanation:
              'Trong đoạn nghe, chuyên gia đề cao việc nghe lặp lại hằng ngày (A) và dùng từ vựng trong công việc (C).',
          },
        ],
      },
    ],
    serverGradingKeys: [
      {
        questionId: 'OSD_B2_CMS_DEMO_L_Q01',
        correctOption: 'A',
        points: 1,
        citation: 'Đoạn 1: "...arbeiten... und besuchen parallel die Berufsschule"',
        trapExplanationVi: 'Bẫy loại trừ: B sai về thời gian (3 năm) và C sai đối tượng.',
        tags: ['Lesen', 'multiple_choice', 'B2'],
      },
      {
        questionId: 'OSD_B2_CMS_DEMO_L_Q02',
        correctOption: 'ung',
        normalizeRule: { trimWhitespace: true, caseInsensitive: true, trimHyphen: true },
        points: 0.25,
        citation: 'Câu 2: "Die Ausbildung"',
        trapExplanationVi: 'Dạng điền đuôi từ ÖSD B2 (0.25 điểm): nhập "-ung" hay "ung" đều được tính đúng.',
        tags: ['Lesen', 'fill_in_blank', 'suffix'],
      },
      {
        questionId: 'OSD_B2_CMS_DEMO_L_Q03',
        correctOption: 'im',
        acceptedAnswers: ['im', 'pro'],
        normalizeRule: { trimWhitespace: true, caseInsensitive: true },
        points: 0.5,
        citation: 'Câu 3: "...im Durchschnitt..."',
        trapExplanationVi: 'Dạng nhiều đáp án chấp nhận (0.5 điểm): chấp nhận cả "im" hoặc "pro".',
        tags: ['Lesen', 'fill_in_blank', 'acceptedAnswers'],
      },
      {
        questionId: 'OSD_B2_CMS_DEMO_L_Q04',
        correctOption: 'drei',
        acceptedAnswers: ['drei', '3'],
        normalizeRule: { trimWhitespace: true, caseInsensitive: true },
        points: 0.25,
        citation: 'Câu 4: "...dauert in der Regel drei Jahre."',
        trapExplanationVi: 'Chấp nhận dạng chữ "drei" hoặc số "3" (0.25 điểm).',
        tags: ['Lesen', 'fill_in_blank', 'number'],
      },
      {
        questionId: 'OSD_B2_CMS_DEMO_H_Q01',
        correctOption: 'A,C',
        points: 1,
        citation: 'Audio Hören Teil 1 (00:45 - 01:30)',
        trapExplanationVi: 'Câu multiple_select yêu cầu chọn đúng tập hợp A và C (không phân biệt thứ tự).',
        tags: ['Hoeren', 'multiple_select', 'B2'],
      },
    ],
  },
};

function maskPhone(phone) {
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}

async function main() {
  const env = loadEnv();
  const dbUrl = env.MIGRATOR_DATABASE_URL || env.DATABASE_URL;
  if (!dbUrl) {
    console.error('❌ Thiếu DATABASE_URL hoặc MIGRATOR_DATABASE_URL trong môi trường.');
    process.exit(1);
  }

  const ssl = resolveSsl(dbUrl);
  const client = new pg.Client({ connectionString: dbUrl, ...(ssl ? { ssl } : {}) });
  await client.connect();

  try {
    await client.query('BEGIN');

    for (const item of DEFAULT_SITE_SETTINGS) {
      await client.query(
        `INSERT INTO site_settings ("key", "value", "is_active", "updated_at", "updated_by")
         VALUES ($1, $2::jsonb, $3, now(), $4)
         ON CONFLICT ("key") DO UPDATE SET
           "value" = EXCLUDED."value",
           "is_active" = EXCLUDED."is_active",
           "updated_by" = EXCLUDED."updated_by",
           "updated_at" = now()`,
        [item.key, JSON.stringify(item.value), item.isActive, item.updatedBy],
      );
    }

    for (const lead of DEMO_LEADS) {
      const createdAt = new Date(Date.now() - lead.hoursAgo * 3600_000);
      const crmSyncedAt = lead.syncedHoursAgo !== null
        ? new Date(Date.now() - lead.syncedHoursAgo * 3600_000)
        : null;

      await client.query(
        `INSERT INTO admin_demo_leads (
           id, full_name, email, phone_masked, phone_plain, audience_type,
           guardian_status, target_program, exam_slug, lesen_score, hoeren_score,
           lead_tier, crm_sync_status, crm_synced_at, created_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11,
           $12, $13, $14, $15
         )
         ON CONFLICT (id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           email = EXCLUDED.email,
           phone_masked = EXCLUDED.phone_masked,
           phone_plain = EXCLUDED.phone_plain,
           audience_type = EXCLUDED.audience_type,
           guardian_status = EXCLUDED.guardian_status,
           target_program = EXCLUDED.target_program,
           exam_slug = EXCLUDED.exam_slug,
           lesen_score = EXCLUDED.lesen_score,
           hoeren_score = EXCLUDED.hoeren_score,
           lead_tier = EXCLUDED.lead_tier`,
        [
          lead.id,
          lead.fullName,
          lead.email,
          maskPhone(lead.phonePlain),
          lead.phonePlain,
          lead.audienceType,
          lead.guardianStatus,
          lead.targetProgram,
          lead.examSlug,
          lead.lesenScore,
          lead.hoerenScore,
          lead.leadTier,
          lead.crmSyncStatus,
          crmSyncedAt,
          createdAt,
        ],
      );
    }

    const auditCountRes = await client.query('SELECT count(*)::int AS cnt FROM admin_audit_logs');
    if ((auditCountRes.rows[0]?.cnt ?? 0) === 0) {
      await client.query(
        `INSERT INTO admin_audit_logs (actor_email, actor_role, action, target_type, target_id, metadata)
         VALUES
           ('system@shd.edu.vn', 'system', 'UPDATE_SITE_SETTING', 'site_settings', 'top_announcement_bar', '{"seeded": true}'::jsonb),
           ('admin@shd.edu.vn', 'super_admin', 'SYNC_LEAD_CRM', 'admin_demo_leads', '10000000-0000-4000-8000-000000000001', '{"target": "One Center CRM", "batch": "initial_demo"}'::jsonb)`,
      );
    }

    for (const gc of DEFAULT_GIFT_CODES) {
      await client.query(
        `INSERT INTO gift_codes (code, description, days_granted, max_uses, expires_at, is_active, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (code) DO UPDATE SET
           description = EXCLUDED.description,
           days_granted = EXCLUDED.days_granted,
           max_uses = EXCLUDED.max_uses,
           expires_at = EXCLUDED.expires_at,
           is_active = EXCLUDED.is_active,
           updated_at = now()`,
        [gc.code, gc.description, gc.daysGranted, gc.maxUses, gc.expiresAt, gc.isActive, gc.createdBy],
      );
    }

    await client.query(
      `INSERT INTO admin_exam_drafts (
         id, exam_code, slug, title, cefr_level, provider_format, workflow_status,
         payload, seo_public_question_orders, created_by, updated_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)
       ON CONFLICT (exam_code) DO UPDATE SET
         title = EXCLUDED.title,
         cefr_level = EXCLUDED.cefr_level,
         provider_format = EXCLUDED.provider_format,
         payload = EXCLUDED.payload,
         workflow_status = CASE
           WHEN admin_exam_drafts.workflow_status = 'published' THEN admin_exam_drafts.workflow_status
           ELSE EXCLUDED.workflow_status
         END,
         ai_check_report = CASE
           WHEN admin_exam_drafts.workflow_status = 'published' THEN admin_exam_drafts.ai_check_report
           ELSE '{}'::jsonb
         END,
         approved_by = CASE
           WHEN admin_exam_drafts.workflow_status = 'published' THEN admin_exam_drafts.approved_by
           ELSE NULL
         END,
         updated_at = now()`,
      [
        DEMO_B2_DRAFT.id,
        DEMO_B2_DRAFT.examCode,
        DEMO_B2_DRAFT.slug,
        DEMO_B2_DRAFT.title,
        DEMO_B2_DRAFT.cefrLevel,
        DEMO_B2_DRAFT.providerFormat,
        DEMO_B2_DRAFT.workflowStatus,
        JSON.stringify(DEMO_B2_DRAFT.payload),
        JSON.stringify(DEMO_B2_DRAFT.seoPublicQuestionOrders),
        DEMO_B2_DRAFT.createdBy,
        DEMO_B2_DRAFT.updatedBy,
      ],
    );

    await client.query('COMMIT');
    console.log(
      `✅ Đã seed ${DEFAULT_SITE_SETTINGS.length} site_settings, ${DEMO_LEADS.length} admin_demo_leads, ${DEFAULT_GIFT_CODES.length} gift_codes và 1 bản nháp mẫu ÖSD B2.`,
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('❌ Lỗi db:seed-admin:', err.message);
  process.exit(1);
});
