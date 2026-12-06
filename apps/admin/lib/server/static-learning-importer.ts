import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  LearningLessonLevelCode,
  LearningLessonType,
} from '@shd/contracts';

export interface StaticLessonSeedRecord {
  slug: string;
  lessonType: LearningLessonType;
  levelCode: LearningLessonLevelCode;
  examStandardCode: string | null;
  title: string;
  summary: string;
  displayOrder: number;
  payload: Record<string, unknown>;
}

const diktatFileCandidates = [
  path.resolve(process.cwd(), 'apps/web/data/diktat-imported.ts'),
  path.resolve(process.cwd(), '../../apps/web/data/diktat-imported.ts'),
  path.resolve(process.cwd(), '../web/data/diktat-imported.ts'),
];

async function readDiktatPackagesFromSource(): Promise<StaticLessonSeedRecord[]> {
  let rawContent: string | null = null;
  for (const candidate of diktatFileCandidates) {
    try {
      rawContent = await readFile(candidate, 'utf8');
      break;
    } catch {
      // Try next workspace path
    }
  }
  if (!rawContent) {
    return [];
  }

  const startMarker = 'export const importedDiktatPackages: DiktatExercisePackage[] = ';
  const startIdx = rawContent.indexOf(startMarker);
  if (startIdx === -1) return [];
  const arrayStart = rawContent.indexOf('[', startIdx + startMarker.length);
  const aliasMarker = '\nconst legacySlugAliasMap';
  const aliasIdx = rawContent.indexOf(aliasMarker, arrayStart);
  if (arrayStart === -1 || aliasIdx === -1) return [];
  const semicolonIdx = rawContent.lastIndexOf(';', aliasIdx);
  if (semicolonIdx === -1) return [];

  try {
    const parsed = JSON.parse(rawContent.slice(arrayStart, semicolonIdx)) as Array<{
      slug: string;
      title: string;
      subtitle: string;
      level: 'B1';
      items: Array<Record<string, unknown>>;
    }>;

    return parsed.map((pkg, idx) => ({
      slug: pkg.slug,
      lessonType: 'diktat' as const,
      levelCode: 'B1' as const,
      examStandardCode: 'shd',
      title: pkg.title,
      summary: pkg.subtitle ?? '',
      displayOrder: 100 + idx,
      payload: {
        subtitle: pkg.subtitle ?? '',
        mode: 'diktat',
        items: pkg.items.map((item) => ({
          ...item,
          startSec: null,
          endSec: null,
        })),
      },
    }));
  } catch {
    return [];
  }
}

const STATIC_SKILL_LESSONS: StaticLessonSeedRecord[] = [
  {
    slug: 'hoeren-b1-am-bahnhof',
    lessonType: 'hoeren',
    levelCode: 'B1',
    examStandardCode: 'goethe',
    title: 'Thông báo ở nhà ga',
    summary: 'Luyện nghe thông báo ngắn và nhận diện thông tin thời gian, địa điểm.',
    displayOrder: 10,
    payload: {
      provider: 'Goethe',
      teil: 'Teil 1',
      topic: 'Giao thông & đời sống',
      durationMinutes: 12,
      description: 'Luyện nghe thông báo ngắn và nhận diện thông tin thời gian, địa điểm.',
      audioUrl: '/audio/goethe-b1/test-01-teil-1.mp3',
      transcript: [
        {
          id: 't1',
          speaker: 'A',
          textDe: 'Der Zug nach Berlin hat heute zehn Minuten Verspätung.',
          textVi: 'Chuyến tàu đi Berlin hôm nay bị trễ mười phút.',
        },
        {
          id: 't2',
          speaker: 'B',
          textDe: 'Bitte warten Sie am Gleis drei.',
          textVi: 'Vui lòng chờ ở sân ga số ba.',
        },
      ],
      questions: [],
      vocabulary: [],
    },
  },
  {
    slug: 'hoeren-a2-im-alltag',
    lessonType: 'hoeren',
    levelCode: 'A2',
    examStandardCode: 'oesd',
    title: 'Một ngày đi làm',
    summary: 'Nghe hội thoại đời sống hàng ngày với tốc độ vừa phải.',
    displayOrder: 5,
    payload: {
      provider: 'ÖSD',
      teil: 'Teil 2',
      topic: 'Công việc',
      durationMinutes: 10,
      description: 'Nghe hội thoại đời sống hàng ngày với tốc độ vừa phải.',
      audioUrl: '/audio/osd-b1/test-01-teil-1.mp3',
      transcript: [
        {
          id: 't1',
          speaker: 'A',
          textDe: 'Wann beginnt dein Arbeitstag?',
          textVi: 'Ngày làm việc của bạn bắt đầu lúc mấy giờ?',
        },
        {
          id: 't2',
          speaker: 'B',
          textDe: 'Um acht Uhr. Ich fahre mit dem Fahrrad.',
          textVi: 'Lúc tám giờ. Tôi đi bằng xe đạp.',
        },
      ],
      questions: [],
      vocabulary: [],
    },
  },
  {
    slug: 'lesen-b1-ausbildung',
    lessonType: 'lesen',
    levelCode: 'B1',
    examStandardCode: 'telc',
    title: 'Thông tin tuyển dụng',
    summary: 'Đọc tin tuyển dụng và tìm thông tin chi tiết trong văn bản.',
    displayOrder: 15,
    payload: {
      provider: 'TELC',
      teil: 'Teil 3',
      topic: 'Đào tạo nghề',
      durationMinutes: 15,
      description: 'Đọc tin tuyển dụng và tìm thông tin chi tiết trong văn bản.',
      content:
        'Die Lernwerkstatt sucht ab September neue Auszubildende. Bewerbungen sind bis zum 15. Juli möglich. Gute Deutschkenntnisse und Interesse an Technik sind wichtig.',
      transcript: [],
      questions: [],
      vocabulary: [],
    },
  },
  {
    slug: 'lesen-a1-einkaufen',
    lessonType: 'lesen',
    levelCode: 'A1',
    examStandardCode: 'goethe',
    title: 'Lịch học của bạn',
    summary: 'Đọc các mẩu tin ngắn và nối thông tin với tình huống phù hợp.',
    displayOrder: 2,
    payload: {
      provider: 'Goethe',
      teil: 'Teil 1',
      topic: 'Sinh hoạt hàng ngày',
      durationMinutes: 10,
      description: 'Đọc các mẩu tin ngắn và nối thông tin với tình huống phù hợp.',
      content:
        'Der Deutschkurs findet am Montag und Mittwoch um 18 Uhr statt. Bitte bringen Sie ein Heft und einen Stift mit.',
      transcript: [],
      questions: [],
      vocabulary: [],
    },
  },
];

const STATIC_SCHREIBEN_SEEDS: StaticLessonSeedRecord[] = [
  {
    slug: 'goethe-b1-aufgabe-1-ausflug-nach-da-lat',
    lessonType: 'schreiben',
    levelCode: 'B1',
    examStandardCode: 'goethe_b1',
    title: 'E-Mail über einen Wochenendausflug',
    summary: 'Du lịch & bạn bè · Goethe B1 Aufgabe 1',
    displayOrder: 20,
    payload: {
      examProvider: 'goethe_b1',
      part: 1,
      partLabel: 'Aufgabe 1',
      taskType: 'INFORMAL_EMAIL',
      topic: 'Du lịch & bạn bè',
      durationSeconds: 1200,
      durationScope: 'TASK',
      instructionDe:
        'Schreiben Sie eine E-Mail an Ihre Freundin Lea.\nSie haben am Wochenende einen Ausflug gemacht. Ihre Freundin Lea konnte leider nicht mitkommen. Schreiben Sie Lea eine E-Mail.',
      instructionVi:
        'Bạn đã đi chơi cuối tuần vừa qua và bạn Lea không thể đi cùng. Hãy viết email cho Lea.',
      bulletPoints: [
        'Beschreiben Sie, wohin Sie gefahren sind. · Kể lại đã đi đâu',
        'Erzählen Sie, was Sie dort gemacht haben. · Kể các hoạt động đã làm',
        'Schlagen Sie einen gemeinsamen Ausflug vor. · Đề nghị một chuyến đi cùng nhau',
      ],
      requirements: [
        { textDe: 'Beschreiben Sie, wohin Sie gefahren sind.', textVi: 'Kể lại đã đi đâu', functionLabel: 'Beschreiben' },
        { textDe: 'Erzählen Sie, was Sie dort gemacht haben.', textVi: 'Kể các hoạt động đã làm', functionLabel: 'Erzählen' },
        { textDe: 'Schlagen Sie einen gemeinsamen Ausflug vor.', textVi: 'Đề nghị một chuyến đi cùng nhau', functionLabel: 'Schlagen' },
      ],
      writingTarget: { approximateWords: 80, register: 'informal', textTypeLabel: 'E-Mail thân mật' },
      outline: [
        { section: 'Anrede', suggestionDe: 'Liebe Lea,' },
        { section: 'Einleitung', suggestionDe: 'Ich möchte dir von meinem Ausflug erzählen.' },
        { section: 'Hauptteil', suggestionDe: 'Wo? Was gemacht? Vorschlag?' },
        { section: 'Schluss', suggestionDe: 'Schreib mir bald! Liebe Grüße', tipVi: 'Kết bài rõ ràng, nhắc lại mục tiêu giao tiếp.' },
      ],
      modelAnswer: {
        textDe:
          'Liebe Lea,\n\nAm Wochenende bin ich mit meiner Schwester nach Da Lat gefahren. Wir haben einen schönen See besucht und viele Fotos gemacht. Das Wetter war kühl und sonnig, deshalb konnten wir den ganzen Tag spazieren gehen.\n\nNächstes Wochenende möchte ich wieder einen Ausflug machen. Hast du Lust, mitzukommen? Schreib mir bitte bald!\n\nLiebe Grüße\nMinh',
        textVi:
          'Lea thân mến,\n\nCuối tuần tôi đã đi Đà Lạt cùng chị gái. Chúng tôi thăm hồ và chụp ảnh. Thời tiết mát và nắng. Cuối tuần sau bạn có muốn đi cùng không? Sớm hồi âm nhé!\n\nThân mến,\nMinh',
      },
      redemittel: [
        { phraseDe: 'Ich möchte dir von … erzählen.', phraseVi: 'Tôi muốn kể cho bạn nghe về …', category: 'Mở bài / triển khai' },
        { phraseDe: 'Hast du Lust, mitzukommen?', phraseVi: 'Bạn có muốn đi cùng không?', category: 'Redemittel' },
        { phraseDe: 'Schreib mir bitte bald!', phraseVi: 'Hãy sớm viết lại cho tôi nhé!', category: 'Kết bài' },
      ],
    },
  },
  {
    slug: 'goethe-b1-aufgabe-2-handys-in-der-schule',
    lessonType: 'schreiben',
    levelCode: 'B1',
    examStandardCode: 'goethe_b1',
    title: 'Forumsbeitrag: Handys in der Schule',
    summary: 'Đời sống & công nghệ · Goethe B1 Aufgabe 2',
    displayOrder: 21,
    payload: {
      examProvider: 'goethe_b1',
      part: 2,
      partLabel: 'Aufgabe 2',
      taskType: 'FORUM_POST',
      topic: 'Đời sống & công nghệ',
      durationSeconds: 1500,
      durationScope: 'TASK',
      instructionDe:
        'Schreiben Sie einen Beitrag in einem Online-Forum.\nIn einem Online-Forum diskutieren Menschen über das Thema „Handys in der Schule“. Schreiben Sie Ihre Meinung.',
      instructionVi: 'Viết bài nêu quan điểm trên diễn đàn về điện thoại trong trường học.',
      bulletPoints: [
        'Sagen Sie Ihre Meinung zum Thema. · Trình bày quan điểm',
        'Begründen Sie Ihre Meinung. · Đưa ra lý do',
        'Nennen Sie ein Beispiel aus Ihrer Erfahrung. · Đưa ra ví dụ phù hợp',
      ],
      requirements: [
        { textDe: 'Sagen Sie Ihre Meinung zum Thema.', textVi: 'Trình bày quan điểm', functionLabel: 'Sagen' },
        { textDe: 'Begründen Sie Ihre Meinung.', textVi: 'Đưa ra lý do', functionLabel: 'Begründen' },
        { textDe: 'Nennen Sie ein Beispiel aus Ihrer Erfahrung.', textVi: 'Đưa ra ví dụ phù hợp', functionLabel: 'Nennen' },
      ],
      writingTarget: { approximateWords: 80, register: 'neutral', textTypeLabel: 'Diễn đàn / Forumsbeitrag' },
      outline: [
        { section: 'Einleitung', suggestionDe: 'Ich finde das Thema interessant.' },
        { section: 'Meinung', suggestionDe: 'Meiner Meinung nach …' },
        { section: 'Begründung', suggestionDe: 'Ein wichtiger Grund dafür ist …' },
        { section: 'Schluss', suggestionDe: 'Deshalb denke ich, dass …', tipVi: 'Kết bài rõ ràng, nhắc lại mục tiêu giao tiếp.' },
      ],
      modelAnswer: {
        textDe:
          'Ich finde das Thema Handys in der Schule sehr interessant. Meiner Meinung nach dürfen Schülerinnen und Schüler ihre Handys benutzen, aber nur in bestimmten Situationen. In meiner Klasse bleiben die Handys während der Stunde in der Tasche.',
        textVi:
          'Tôi thấy chủ đề điện thoại ở trường rất thú vị. Theo tôi học sinh có thể dùng điện thoại nhưng chỉ trong một số tình huống nhất định.',
      },
      redemittel: [
        { phraseDe: 'Meiner Meinung nach …', phraseVi: 'Theo quan điểm của tôi …', category: 'Mở bài' },
        { phraseDe: 'Ein wichtiger Grund dafür ist …', phraseVi: 'Một lý do quan trọng là …', category: 'Redemittel' },
      ],
    },
  },
  {
    slug: 'goethe-b1-aufgabe-3-termin-verschieben',
    lessonType: 'schreiben',
    levelCode: 'B1',
    examStandardCode: 'goethe_b1',
    title: 'Formelle E-Mail: Termin verschieben',
    summary: 'Học tập & lịch hẹn · Goethe B1 Aufgabe 3',
    displayOrder: 22,
    payload: {
      examProvider: 'goethe_b1',
      part: 3,
      partLabel: 'Aufgabe 3',
      taskType: 'FORMAL_EMAIL',
      topic: 'Học tập & lịch hẹn',
      durationSeconds: 900,
      durationScope: 'TASK',
      instructionDe:
        'Schreiben Sie eine E-Mail an Ihre Kursleiterin.\nIhre Kursleiterin Frau Weber hat Sie zu einem Gespräch eingeladen. Leider können Sie zu diesem Termin nicht kommen.',
      instructionVi: 'Viết email xin dời lịch hẹn gặp cô giáo Frau Weber.',
      bulletPoints: [
        'Entschuldigen Sie sich höflich. · Xin lỗi lịch sự',
        'Erklären Sie den Grund. · Nêu lý do',
        'Bitten Sie um einen neuen Termin. · Đề xuất lịch khác',
      ],
      requirements: [
        { textDe: 'Entschuldigen Sie sich höflich.', textVi: 'Xin lỗi lịch sự', functionLabel: 'Entschuldigen' },
        { textDe: 'Erklären Sie den Grund.', textVi: 'Nêu lý do', functionLabel: 'Erklären' },
        { textDe: 'Bitten Sie um einen neuen Termin.', textVi: 'Đề xuất lịch khác', functionLabel: 'Bitten' },
      ],
      writingTarget: { approximateWords: 40, register: 'formal', textTypeLabel: 'E-Mail trang trọng' },
      outline: [
        { section: 'Anrede', suggestionDe: 'Sehr geehrte Frau Weber,' },
        { section: 'Entschuldigung', suggestionDe: 'Es tut mir leid, dass …' },
        { section: 'Grund + Bitte', suggestionDe: 'Leider muss ich … Könnten wir …?' },
        { section: 'Schluss', suggestionDe: 'Mit freundlichen Grüßen' },
      ],
      modelAnswer: {
        textDe:
          'Sehr geehrte Frau Weber,\n\nvielen Dank für Ihre Einladung. Leider kann ich am Dienstag nicht kommen, weil ich einen wichtigen Arzttermin habe. Könnten wir vielleicht am Donnerstag sprechen?\n\nMit freundlichen Grüßen\nMinh Nguyen',
        textVi: 'Kính gửi cô Weber,\n\nCảm ơn lời mời của cô. Thứ Ba tôi bận lịch khám bác sĩ. Chúng ta gặp thứ Năm được không?\n\nTrân trọng.',
      },
      redemittel: [
        { phraseDe: 'Leider kann ich … nicht kommen.', phraseVi: 'Rất tiếc tôi không thể đến …', category: 'Mở bài' },
        { phraseDe: 'Mit freundlichen Grüßen', phraseVi: 'Trân trọng', category: 'Kết bài' },
      ],
    },
  },
  {
    slug: 'osd-zdo-b1-schreiben-kursbeginn',
    lessonType: 'schreiben',
    levelCode: 'B1',
    examStandardCode: 'osd_zdo_b1',
    title: 'Antwort-E-Mail zum neuen Kursbeginn',
    summary: 'Học tập & công việc · ÖSD ZDÖ B1',
    displayOrder: 23,
    payload: {
      examProvider: 'osd_zdo_b1',
      part: 1,
      partLabel: 'Schreiben',
      taskType: 'REPLY_EMAIL',
      topic: 'Học tập & công việc',
      durationSeconds: 2400,
      durationScope: 'TASK',
      instructionDe:
        'Antworten Sie auf die E-Mail der Sprachschule.\nIhr Deutschkurs beginnt einen Monat später. Bitte schreiben Sie uns, ob Sie weiterhin teilnehmen möchten und welche Kurszeiten für Sie passen.',
      instructionVi: 'Trả lời email trung tâm tiếng Đức tại Viên về lịch khai giảng mới.',
      bulletPoints: [
        'Bedanken Sie sich für die Information. · Cảm ơn thông tin',
        'Sagen Sie, ob Sie teilnehmen möchten. · Xác nhận ý định học',
        'Erklären Sie Ihre Arbeitssituation. · Giải thích tình hình công việc',
        'Fragen Sie nach einem Abendkurs. · Hỏi lớp buổi tối',
      ],
      requirements: [
        { textDe: 'Bedanken Sie sich für die Information.', textVi: 'Cảm ơn thông tin', functionLabel: 'Bedanken' },
        { textDe: 'Sagen Sie, ob Sie teilnehmen möchten.', textVi: 'Xác nhận ý định học', functionLabel: 'Sagen' },
        { textDe: 'Erklären Sie Ihre Arbeitssituation.', textVi: 'Giải thích tình hình công việc', functionLabel: 'Erklären' },
        { textDe: 'Fragen Sie nach einem Abendkurs.', textVi: 'Hỏi lớp buổi tối', functionLabel: 'Fragen' },
      ],
      writingTarget: { approximateWords: null, register: 'formal', textTypeLabel: 'Antwort-E-Mail' },
      outline: [
        { section: 'Anrede', suggestionDe: 'Sehr geehrte Damen und Herren,' },
        { section: 'Bezug', suggestionDe: 'Vielen Dank für Ihre Nachricht.' },
        { section: 'Vier Punkte', suggestionDe: 'Danke -> Teilnahme -> Arbeit -> Abendkurs' },
        { section: 'Schluss', suggestionDe: 'Ich freue mich auf Ihre Antwort.' },
      ],
      modelAnswer: {
        textDe:
          'Sehr geehrte Damen und Herren,\n\nvielen Dank für Ihre Nachricht über den neuen Kursbeginn. Ich möchte weiterhin am Deutschkurs teilnehmen. Zurzeit arbeite ich jeden Tag bis 17 Uhr. Gibt es vielleicht einen Abendkurs nach 18 Uhr?\n\nMit freundlichen Grüßen\nMinh Nguyen',
        textVi: 'Kính gửi quý trung tâm,\n\nCảm ơn thông báo lịch mới. Tôi vẫn muốn tham gia học nhưng làm việc đến 17h, xin hỏi có lớp tối sau 18h không?\n\nTrân trọng.',
      },
      redemittel: [
        { phraseDe: 'Vielen Dank für Ihre Nachricht.', phraseVi: 'Cảm ơn thông tin của quý vị.', category: 'Mở bài' },
        { phraseDe: 'Gibt es vielleicht einen Abendkurs?', phraseVi: 'Có lớp buổi tối không?', category: 'Redemittel' },
      ],
    },
  },
  {
    slug: 'goethe-b2-teil-1-smartphones-im-unterricht',
    lessonType: 'schreiben',
    levelCode: 'B2',
    examStandardCode: 'goethe_b2',
    title: 'Forumsbeitrag: Smartphones im Unterricht',
    summary: 'Công nghệ & giáo dục · Goethe B2 Teil 1',
    displayOrder: 30,
    payload: {
      examProvider: 'goethe_b2',
      part: 1,
      partLabel: 'Teil 1',
      taskType: 'FORUM_POST',
      topic: 'Công nghệ & giáo dục',
      durationSeconds: 4500,
      durationScope: 'MODULE',
      instructionDe:
        'Schreiben Sie einen Forumsbeitrag zum Thema „Smartphones im Unterricht“.\nIn einem Jugendforum wird diskutiert, ob Smartphones im Unterricht benutzt werden sollten.',
      instructionVi: 'Viết bài diễn đàn B2 nêu quan điểm, lý do và giải pháp thay thế.',
      bulletPoints: [
        'Äußern Sie Ihre Meinung zur Nutzung von Smartphones. · Nêu ý kiến',
        'Nennen Sie Gründe für die Beliebtheit. · Nêu lý do phổ biến',
        'Beschreiben Sie sinnvolle Alternativen oder Regeln. · Nêu giải pháp',
        'Erklären Sie Vorteile dieser Alternativen. · Phân tích lợi ích',
      ],
      requirements: [
        { textDe: 'Äußern Sie Ihre Meinung zur Nutzung von Smartphones.', textVi: 'Nêu ý kiến', functionLabel: 'Äußern' },
        { textDe: 'Nennen Sie Gründe für die Beliebtheit.', textVi: 'Nêu lý do phổ biến', functionLabel: 'Nennen' },
        { textDe: 'Beschreiben Sie sinnvolle Alternativen oder Regeln.', textVi: 'Nêu giải pháp', functionLabel: 'Beschreiben' },
        { textDe: 'Erklären Sie Vorteile dieser Alternativen.', textVi: 'Phân tích lợi ích', functionLabel: 'Erklären' },
      ],
      writingTarget: { approximateWords: 150, register: 'neutral', textTypeLabel: 'Bài lập luận B2' },
      outline: [
        { section: 'Einleitung', suggestionDe: 'Das Thema wird kontrovers diskutiert.' },
        { section: 'Position', suggestionDe: 'Meiner Ansicht nach …' },
        { section: 'Argumente', suggestionDe: 'Ein Grund dafür … Hinzu kommt …' },
        { section: 'Fazit', suggestionDe: 'Zusammenfassend lässt sich sagen …' },
      ],
      modelAnswer: {
        textDe:
          'Die Nutzung von Smartphones im Unterricht wird seit Jahren kontrovers diskutiert. Meiner Ansicht nach sollten Smartphones nicht grundsätzlich verboten werden, sondern mit klaren Nutzungsregeln erlaubt sein.',
        textVi: 'Việc dùng điện thoại trong giờ học được tranh luận nhiều năm. Theo tôi không nên cấm tuyệt đối mà cần quy định sử dụng rõ ràng.',
      },
      redemittel: [
        { phraseDe: 'wird kontrovers diskutiert', phraseVi: 'được tranh luận trái chiều', category: 'Mở bài' },
        { phraseDe: 'Einerseits … Andererseits …', phraseVi: 'Một mặt … mặt khác …', category: 'Lập luận' },
      ],
    },
  },
  {
    slug: 'goethe-b2-teil-2-bericht-verzoegerung',
    lessonType: 'schreiben',
    levelCode: 'B2',
    examStandardCode: 'goethe_b2',
    title: 'Formelle Mitteilung: Verzögerung eines Berichts',
    summary: 'Công việc & trách nhiệm · Goethe B2 Teil 2',
    displayOrder: 31,
    payload: {
      examProvider: 'goethe_b2',
      part: 2,
      partLabel: 'Teil 2',
      taskType: 'FORMAL_MESSAGE',
      topic: 'Công việc & trách nhiệm',
      durationSeconds: 4500,
      durationScope: 'MODULE',
      instructionDe:
        'Schreiben Sie eine Nachricht an Ihren Vorgesetzten.\nWegen mehrerer Aufgaben können Sie einen Bericht nicht rechtzeitig fertigstellen.',
      instructionVi: 'Viết thông báo chuyên nghiệp cho cấp trên về việc chậm nộp báo cáo.',
      bulletPoints: [
        'Beschreiben Sie Ihre Situation.',
        'Begründen Sie die Verzögerung.',
        'Machen Sie einen Vorschlag.',
        'Zeigen Sie Verständnis für die Situation des Teams.',
      ],
      requirements: [
        { textDe: 'Beschreiben Sie Ihre Situation.', textVi: 'Mô tả tình huống', functionLabel: 'Beschreiben' },
        { textDe: 'Begründen Sie die Verzögerung.', textVi: 'Giải thích nguyên nhân', functionLabel: 'Begründen' },
      ],
      writingTarget: { approximateWords: 100, register: 'formal', textTypeLabel: 'Thông điệp công việc' },
      outline: [
        { section: 'Anrede', suggestionDe: 'Sehr geehrter Herr Berg,' },
        { section: 'Situation', suggestionDe: 'Ich möchte Sie darüber informieren, dass …' },
        { section: 'Vorschlag', suggestionDe: 'Ich schlage vor, dass …' },
        { section: 'Schluss', suggestionDe: 'Vielen Dank für Ihr Verständnis.' },
      ],
      modelAnswer: {
        textDe:
          'Sehr geehrter Herr Berg,\n\nich möchte Sie darüber informieren, dass ich den Bericht für Freitag leider nicht rechtzeitig fertigstellen kann. Ich schlage vor, den Bericht am Montagvormittag abzugeben.\n\nMit freundlichen Grüßen\nMinh Nguyen',
        textVi: 'Kính gửi ông Berg,\n\nTôi xin thông báo chưa kịp hoàn thành báo cáo thứ Sáu và đề xuất gửi vào sáng thứ Hai.\n\nTrân trọng.',
      },
      redemittel: [
        { phraseDe: 'Ich möchte Sie darüber informieren, dass …', phraseVi: 'Tôi muốn thông báo rằng …', category: 'Mở bài' },
        { phraseDe: 'Vielen Dank für Ihr Verständnis.', phraseVi: 'Cảm ơn sự thông cảm.', category: 'Kết bài' },
      ],
    },
  },
  {
    slug: 'osd-b2-aufgabe-1-weiterbildung-wien',
    lessonType: 'schreiben',
    levelCode: 'B2',
    examStandardCode: 'osd_zb2',
    title: 'Formelles E-Mail: Anfrage zur Weiterbildung',
    summary: 'Học tập & nghề nghiệp · ÖSD B2 Aufgabe 1',
    displayOrder: 32,
    payload: {
      examProvider: 'osd_zb2',
      part: 1,
      partLabel: 'Aufgabe 1',
      taskType: 'FORMAL_EMAIL',
      topic: 'Học tập & nghề nghiệp',
      durationSeconds: 5400,
      durationScope: 'MODULE',
      instructionDe:
        'Schreiben Sie ein formelles E-Mail an eine Bildungseinrichtung.\nSie interessieren sich für eine berufliche Weiterbildung in Wien.',
      instructionVi: 'Viết email trang trọng hỏi thông tin khóa đào tạo nghề tại Viên.',
      bulletPoints: [
        'Erklären Sie den Grund Ihrer Anfrage.',
        'Fragen Sie nach dem Zeitplan.',
        'Bitten Sie um Informationen zu den Kosten.',
        'Erklären Sie Ihre berufliche Situation.',
      ],
      requirements: [
        { textDe: 'Erklären Sie den Grund Ihrer Anfrage.', textVi: 'Nêu mục đích liên hệ', functionLabel: 'Erklären' },
        { textDe: 'Fragen Sie nach dem Zeitplan.', textVi: 'Hỏi lịch học', functionLabel: 'Fragen' },
      ],
      writingTarget: { approximateWords: null, register: 'formal', textTypeLabel: 'E-Mail trang trọng' },
      outline: [
        { section: 'Anrede', suggestionDe: 'Sehr geehrte Damen und Herren,' },
        { section: 'Anlass', suggestionDe: 'Ich interessiere mich für …' },
        { section: 'Fragen', suggestionDe: 'Könnten Sie mir bitte mitteilen …?' },
        { section: 'Schluss', suggestionDe: 'Mit freundlichen Grüßen' },
      ],
      modelAnswer: {
        textDe:
          'Sehr geehrte Damen und Herren,\n\nauf Ihrer Website habe ich Informationen über Ihre Weiterbildung gefunden. Könnten Sie mir bitte mitteilen, an welchen Wochentagen der Unterricht stattfindet und welche Kosten anfallen?\n\nMit freundlichen Grüßen\nMinh Nguyen',
        textVi: 'Kính gửi quý đơn vị,\n\nTôi quan tâm đến khóa đào tạo của quý vị và xin hỏi lịch học cũng như chi phí.\n\nTrân trọng.',
      },
      redemittel: [
        { phraseDe: 'Ich interessiere mich für …', phraseVi: 'Tôi quan tâm đến …', category: 'Mở bài' },
        { phraseDe: 'Vielen Dank im Voraus.', phraseVi: 'Xin cảm ơn trước.', category: 'Kết bài' },
      ],
    },
  },
  {
    slug: 'osd-b2-aufgabe-2-homeoffice',
    lessonType: 'schreiben',
    levelCode: 'B2',
    examStandardCode: 'osd_zb2',
    title: 'Argumentativer Text zum Thema Homeoffice',
    summary: 'Công việc & xã hội · ÖSD B2 Aufgabe 2',
    displayOrder: 33,
    payload: {
      examProvider: 'osd_zb2',
      part: 2,
      partLabel: 'Aufgabe 2',
      taskType: 'ARGUMENTATIVE_TEXT',
      topic: 'Công việc & xã hội',
      durationSeconds: 5400,
      durationScope: 'MODULE',
      instructionDe:
        'Nehmen Sie zum Thema „Homeoffice“ Stellung.\nImmer mehr Menschen arbeiten regelmäßig von zu Hause.',
      instructionVi: 'Viết bài lập luận phân tích ưu, nhược điểm và quan điểm về Homeoffice.',
      bulletPoints: [
        'Beschreiben Sie die aktuelle Entwicklung.',
        'Nennen Sie Vorteile.',
        'Nennen Sie mögliche Nachteile.',
        'Begründen Sie Ihre eigene Position.',
      ],
      requirements: [
        { textDe: 'Beschreiben Sie die aktuelle Entwicklung.', textVi: 'Giới thiệu xu hướng', functionLabel: 'Beschreiben' },
        { textDe: 'Nennen Sie Vorteile.', textVi: 'Phân tích lợi ích', functionLabel: 'Nennen' },
      ],
      writingTarget: { approximateWords: null, register: 'neutral', textTypeLabel: 'Bài lập luận' },
      outline: [
        { section: 'Einleitung', suggestionDe: 'In den letzten Jahren …' },
        { section: 'Vorteile', suggestionDe: 'Ein großer Vorteil besteht darin, dass …' },
        { section: 'Nachteile', suggestionDe: 'Allerdings darf man nicht vergessen, dass …' },
        { section: 'Position', suggestionDe: 'Aus diesen Gründen bin ich der Meinung …' },
      ],
      modelAnswer: {
        textDe:
          'In den letzten Jahren hat das Arbeiten im Homeoffice deutlich an Bedeutung gewonnen. Ein wesentlicher Vorteil ist die Zeitersparnis. Meiner Ansicht nach ist ein ausgewogenes Hybrid-Modell besonders sinnvoll.',
        textVi: 'Những năm gần đây làm việc từ xa ngày càng phổ biến. Theo tôi mô hình kết hợp là hợp lý nhất.',
      },
      redemittel: [
        { phraseDe: 'Ein wesentlicher Vorteil besteht darin, dass …', phraseVi: 'Một ưu điểm đáng kể là …', category: 'Lập luận' },
        { phraseDe: 'Allerdings gibt es auch Nachteile.', phraseVi: 'Tuy nhiên cũng có bất lợi.', category: 'Phản biện' },
      ],
    },
  },
];

const STATIC_SPRECHEN_SEEDS: StaticLessonSeedRecord[] = [
  ...(['goethe_b1', 'osd_zb1'] as const).flatMap((provider, providerIdx) => [
    {
      slug: `${provider.replace('_', '-')}-teil-1-party-planen`,
      lessonType: 'sprechen' as const,
      levelCode: 'B1' as const,
      examStandardCode: provider,
      title: 'Gemeinsam eine Party planen',
      summary: `${provider.toUpperCase()} · Teil 1 Dialog lập kế hoạch`,
      displayOrder: 40 + providerIdx * 3,
      payload: {
        examProvider: provider,
        part: 1,
        taskType: 'PLAN_DIALOG',
        topic: 'eine Party organisieren',
        durationSeconds: 180,
        instructionDe:
          'Sie möchten zusammen eine kleine Party für Ihre Freunde organisieren. Besprechen Sie die folgenden Punkte.',
        instructionVi: 'Bạn cùng người thi tổ chức một buổi tiệc nhỏ và thống nhất kế hoạch.',
        bulletPoints: ['Wann? · Khi nào?', 'Wo? · Ở đâu?', 'Was vorbereiten? · Chuẩn bị gì?', 'Wer bringt was mit? · Ai mang gì?'],
        dialogueTurns: [
          { speaker: 'A', textDe: 'Hallo! Wir sollen zusammen eine Party organisieren. Hast du eine Idee?', textVi: 'Mở lời và chủ động hỏi ý kiến.', functionLabel: 'MỞ ĐẦU' },
          { speaker: 'B', textDe: 'Ja, gern. Wie wäre es mit Samstagabend?', textVi: 'Đề xuất thời gian.', functionLabel: 'ĐỀ XUẤT' },
        ],
        redemittel: [
          { phraseDe: 'Wir sollten ... organisieren.', phraseVi: 'Chúng ta nên tổ chức ...', category: 'Nêu vấn đề' },
          { phraseDe: 'Wie wäre es mit ...?', phraseVi: 'Hay là ... thì sao?', category: 'Đề xuất' },
        ],
        isSelfStudySample: true,
      },
    },
    {
      slug: `${provider.replace('_', '-')}-teil-2-kinder-und-mobiltelefone`,
      lessonType: 'sprechen' as const,
      levelCode: 'B1' as const,
      examStandardCode: provider,
      title: 'Kinder und Mobiltelefone',
      summary: `${provider.toUpperCase()} · Teil 2 Thuyết trình 5 Folien`,
      displayOrder: 41 + providerIdx * 3,
      payload: {
        examProvider: provider,
        part: 2,
        taskType: 'PRESENTATION_SLIDES',
        topic: 'Kinder und Mobiltelefone',
        durationSeconds: 180,
        instructionDe: 'Präsentieren Sie das Thema „Kinder und Mobiltelefone“.',
        instructionVi: 'Trình bày 5 Folien về chủ đề trẻ em và điện thoại di động.',
        bulletPoints: ['Folie 1 · Einführung', 'Folie 2 · Erfahrungen', 'Folie 3 · Heimatland', 'Folie 4 · Pro & Kontra', 'Folie 5 · Schluss'],
        slides: [
          {
            folieNumber: 1,
            titleDe: 'Einführung',
            titleVi: 'Giới thiệu',
            contentDe: 'Guten Tag! Heute möchte ich über das Thema „Kinder und Mobiltelefone“ sprechen.',
            contentVi: 'Xin chào! Hôm nay tôi muốn nói về chủ đề trẻ em và điện thoại.',
            pedagogicalTip: 'Giới thiệu ngắn gọn cấu trúc bài nói.',
          },
        ],
        redemittel: [
          { phraseDe: 'Heute möchte ich über ... sprechen.', phraseVi: 'Hôm nay tôi muốn nói về ...', category: 'Mở bài' },
          { phraseDe: 'Vielen Dank fürs Zuhören!', phraseVi: 'Cảm ơn vì đã lắng nghe!', category: 'Kết bài' },
        ],
        isSelfStudySample: true,
      },
    },
    {
      slug: `${provider.replace('_', '-')}-teil-3-ruckmeldung-und-fragen`,
      lessonType: 'sprechen' as const,
      levelCode: 'B1' as const,
      examStandardCode: provider,
      title: 'Rückmeldung und Fragen',
      summary: `${provider.toUpperCase()} · Teil 3 Phản hồi & hỏi đáp`,
      displayOrder: 42 + providerIdx * 3,
      payload: {
        examProvider: provider,
        part: 3,
        taskType: 'FEEDBACK_QA',
        topic: 'Nach der Präsentation',
        durationSeconds: 120,
        instructionDe: 'Geben Sie eine Rückmeldung und stellen Sie eine passende Frage.',
        instructionVi: 'Nhận xét, đặt câu hỏi cho bạn thi và trả lời câu hỏi.',
        bulletPoints: ['Rückmeldung · Nhận xét', 'Frage stellen · Đặt câu hỏi', 'Antworten · Trả lời'],
        feedbackCards: [
          {
            category: 'Rückmeldung',
            phraseDe: 'Deine Präsentation hat mir gut gefallen.',
            phraseVi: 'Mình rất thích bài trình bày của bạn.',
          },
        ],
        redemittel: [
          { phraseDe: 'Ich habe dazu eine Frage.', phraseVi: 'Mình có một câu hỏi về điều đó.', category: 'Đặt câu hỏi' },
        ],
        isSelfStudySample: true,
      },
    },
  ]),
  {
    slug: 'osd-zdo-b1-teil-1-kennenlernen',
    lessonType: 'sprechen',
    levelCode: 'B1',
    examStandardCode: 'osd_zdo_b1',
    title: 'Sich gegenseitig kennenlernen',
    summary: 'ÖSD ZDÖ B1 · Teil 1 Làm quen và giới thiệu',
    displayOrder: 46,
    payload: {
      examProvider: 'osd_zdo_b1',
      part: 1,
      taskType: 'PLAN_DIALOG',
      topic: 'Kennenlernen',
      durationSeconds: 180,
      instructionDe: 'Lernen Sie Ihre Gesprächspartnerin oder Ihren Gesprächspartner kennen.',
      instructionVi: 'Làm quen về nơi ở, công việc, sở thích, ngôn ngữ.',
      bulletPoints: ['Wohnort', 'Beruf', 'Freizeit', 'Sprachen'],
      dialogueTurns: [
        { speaker: 'A', textDe: 'Guten Tag! Ich heiße Mai. Wie heißen Sie?', textVi: 'Chào và giới thiệu tên.', functionLabel: 'CHÀO HỎI' },
        { speaker: 'B', textDe: 'Ich heiße Lukas. Freut mich! Wo wohnen Sie?', textVi: 'Chào đáp và hỏi nơi ở.', functionLabel: 'HỎI THÊM' },
      ],
      redemittel: [
        { phraseDe: 'Freut mich, Sie kennenzulernen.', phraseVi: 'Rất vui được làm quen.', category: 'Mở đầu' },
      ],
      isSelfStudySample: true,
    },
  },
  {
    slug: 'osd-zdo-b1-teil-2-alltagsthema-sprechen',
    lessonType: 'sprechen',
    levelCode: 'B1',
    examStandardCode: 'osd_zdo_b1',
    title: 'Über ein Alltagsthema sprechen',
    summary: 'ÖSD ZDÖ B1 · Teil 2 Thảo luận chủ đề Freizeit und Sport',
    displayOrder: 47,
    payload: {
      examProvider: 'osd_zdo_b1',
      part: 2,
      taskType: 'PLAN_DIALOG',
      topic: 'Freizeit und Sport',
      durationSeconds: 240,
      instructionDe: 'Sprechen Sie miteinander über das Thema „Freizeit und Sport“.',
      instructionVi: 'Trao đổi về thời gian rảnh và thể thao.',
      bulletPoints: ['Erfahrungen', 'Meinung', 'Beispiele', 'Nachfragen'],
      dialogueTurns: [
        { speaker: 'A', textDe: 'Was machen Sie in Ihrer Freizeit am liebsten?', textVi: 'Hỏi mở đầu.', functionLabel: 'MỞ ĐẦU' },
        { speaker: 'B', textDe: 'Ich fahre gern Rad, weil ich mich dabei entspannen kann.', textVi: 'Trả lời kèm lý do.', functionLabel: 'LÝ GIẢI' },
      ],
      redemittel: [
        { phraseDe: 'Meiner Meinung nach ...', phraseVi: 'Theo tôi...', category: 'Ý kiến' },
      ],
      isSelfStudySample: true,
    },
  },
  {
    slug: 'osd-zdo-b1-teil-3-ausflug-planen',
    lessonType: 'sprechen',
    levelCode: 'B1',
    examStandardCode: 'osd_zdo_b1',
    title: 'Gemeinsam einen Ausflug planen',
    summary: 'ÖSD ZDÖ B1 · Teil 3 Lên kế hoạch chuyến đi cùng bạn',
    displayOrder: 48,
    payload: {
      examProvider: 'osd_zdo_b1',
      part: 3,
      taskType: 'PLAN_DIALOG',
      topic: 'einen Ausflug planen',
      durationSeconds: 180,
      instructionDe: 'Planen Sie gemeinsam einen Ausflug mit Freunden.',
      instructionVi: 'Cùng lập kế hoạch đi chơi cuối tuần.',
      bulletPoints: ['Wann?', 'Wohin?', 'Wie fahren?', 'Was mitnehmen?'],
      dialogueTurns: [
        { speaker: 'A', textDe: 'Wir möchten am Wochenende einen Ausflug machen. Wohin könnten wir fahren?', textVi: 'Đặt vấn đề và gợi ý.', functionLabel: 'MỞ ĐẦU' },
        { speaker: 'B', textDe: 'Vielleicht an einen See? Wollen wir mit dem Zug fahren?', textVi: 'Đề xuất địa điểm và phương tiện.', functionLabel: 'ĐỀ XUẤT' },
      ],
      redemittel: [
        { phraseDe: 'Wollen wir ...?', phraseVi: 'Chúng ta ... nhé?', category: 'Đề xuất' },
      ],
      isSelfStudySample: true,
    },
  },
];

export async function collectStaticLessonSeedRecords(): Promise<StaticLessonSeedRecord[]> {
  const diktatSeeds = await readDiktatPackagesFromSource();
  return [
    ...STATIC_SKILL_LESSONS,
    ...STATIC_SCHREIBEN_SEEDS,
    ...STATIC_SPRECHEN_SEEDS,
    ...diktatSeeds,
  ];
}
