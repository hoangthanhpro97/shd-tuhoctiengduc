import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogClient } from '../components/CatalogClient';
import { MediaVaultClient } from '../components/MediaVaultClient';
import { PresignMediaUploadSchema } from '../lib/media-presign';
import { ADMIN_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));

const mockS3Send = vi.fn();
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = mockS3Send;
  },
  PutObjectCommand: class {
    constructor(public input: unknown) {}
  },
  HeadObjectCommand: class {
    constructor(public input: unknown) {}
  },
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn().mockResolvedValue('https://r2.example.cloudflarestorage.com/presigned-put'),
}));

const mockAdminQuery = vi.fn();
const mockRecordAudit = vi.fn().mockResolvedValue({});

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockAdminQuery,
  }),
}));

vi.mock('../lib/server/audit', () => ({
  recordAdminAuditLog: mockRecordAudit,
  listAdminAuditLogs: vi.fn().mockResolvedValue([]),
}));

function buildRoleRequest(url: string, method: string, role: AnyAdminRole, body?: unknown): NextRequest {
  const secret = process.env.ADMIN_SESSION_SECRET!;
  const user =
    role === 'admin' || role === 'super_admin'
      ? { ...ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser, role }
      : role === 'advisor' || role === 'consultant'
        ? { ...ADMIN_ROLE_DEFINITIONS.consultant.defaultUser, role }
        : { email: `${role}@shd.edu.vn`, name: `Role ${role}`, role };
  const token = createAdminSessionToken(user, secret, 60_000);
  return new NextRequest(url, {
    method,
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('@shd/admin WP06 M02 Master Catalog & M06 R2 Media Vault', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-admin-secret-key-min-32-chars';
    process.env.SHD_RUNTIME_STAGE = 'test';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'http://localhost:3000';
    process.env.R2_S3_ENDPOINT = 'https://test-account.r2.cloudflarestorage.com';
    process.env.R2_ACCESS_KEY_ID = 'test-access-key';
    process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
    process.env.R2_BUCKET_NAME = 'shd-media-test';
    delete process.env.R2_STORAGE_QUOTA_BYTES;
  });

  it('M02 Catalog: enforces RBAC, duplicate code 409, FK reference delete protection 409, and question-type validation', async () => {
    const levelIdUsed = '00000000-0000-4000-8100-000000000001';
    const levelIdUnused = '00000000-0000-4000-8100-000000000002';
    const topicIdTagged = '00000000-0000-4000-8200-000000000001';
    const topicIdFree = '00000000-0000-4000-8200-000000000002';
    const examId = '00000000-0000-4000-8300-000000000001';

    const seenCodes = new Set(['A1', 'B1']);

    mockAdminQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      const n = sql.replace(/\s+/g, ' ').trim();
      if (n.includes('FROM levels l LEFT JOIN exams e ON e.level_id = l.id GROUP BY')) {
        return {
          rows: [
            { id: levelIdUsed, code: 'B1', name: 'B1', rank_order: 3, is_active: true, description: null, exam_count: 15, updated_at: new Date() },
            { id: levelIdUnused, code: 'C2', name: 'C2', rank_order: 6, is_active: true, description: null, exam_count: 0, updated_at: new Date() },
          ],
        };
      }
      if (n.startsWith('INSERT INTO levels')) {
        const code = String(params[0]);
        if (seenCodes.has(code)) {
          throw Object.assign(new Error('duplicate'), { code: '23505' });
        }
        seenCodes.add(code);
        return {
          rows: [{ id: levelIdUnused, code, name: String(params[1]), rank_order: Number(params[2]), is_active: true, description: null, updated_at: new Date() }],
        };
      }
      if (n.includes('FROM levels l LEFT JOIN exams e ON e.level_id = l.id WHERE l.id = $1')) {
        const id = String(params[0]);
        return {
          rows: id === levelIdUsed ? [{ code: 'B1', exam_count: 15 }] : [{ code: 'C2', exam_count: 0 }],
        };
      }
      if (n.includes('FROM learning_topics lt LEFT JOIN exam_topic_tags ett ON ett.topic_id = lt.id WHERE lt.id = $1')) {
        const id = String(params[0]);
        return {
          rows: id === topicIdTagged ? [{ code: 'beruf', exam_count: 2 }] : [{ code: 'hobby', exam_count: 0 }],
        };
      }
      if (n.startsWith('SELECT id, slug FROM exams WHERE id = $1')) {
        return { rows: [{ id: examId, slug: 'osd-b1-test-01' }] };
      }
      if (n.startsWith('INSERT INTO question_types')) {
        return {
          rows: [{ id: '00000000-0000-4000-8400-000000000001', code: params[0], name: params[1], scoring_method: params[2], is_active: true, description: null, updated_at: new Date() }],
        };
      }
      return { rows: [] };
    });

    const { GET: catalogGet } = await import('../app/api/v1/catalog/route');
    const { POST: levelPost } = await import('../app/api/v1/catalog/levels/route');
    const { DELETE: levelDelete } = await import('../app/api/v1/catalog/levels/[id]/route');
    const { DELETE: topicDelete } = await import('../app/api/v1/catalog/topics/[id]/route');
    const { PUT: tagsPut } = await import('../app/api/v1/catalog/topics/tags/route');
    const { POST: qtPost } = await import('../app/api/v1/catalog/question-types/route');

    // RBAC checks
    expect((await catalogGet(buildRoleRequest('http://localhost:3001/api/v1/catalog', 'GET', 'advisor'))).status).toBe(403);
    expect((await catalogGet(buildRoleRequest('http://localhost:3001/api/v1/catalog', 'GET', 'auditor'))).status).toBe(200);
    expect((await catalogGet(buildRoleRequest('http://localhost:3001/api/v1/catalog', 'GET', 'teacher'))).status).toBe(200);

    // Auditor & advisor blocked on writes
    expect(
      (await levelPost(
        buildRoleRequest('http://localhost:3001/api/v1/catalog/levels', 'POST', 'auditor', {
          code: 'C1',
          name: 'C1',
          rankOrder: 5,
        }),
      )).status,
    ).toBe(403);

    // Create valid C1 -> 201, duplicate -> 409
    expect(
      (await levelPost(
        buildRoleRequest('http://localhost:3001/api/v1/catalog/levels', 'POST', 'teacher', {
          code: 'C1',
          name: 'Trình độ C1',
          rankOrder: 5,
        }),
      )).status,
    ).toBe(201);
    expect(
      (await levelPost(
        buildRoleRequest('http://localhost:3001/api/v1/catalog/levels', 'POST', 'teacher', {
          code: 'C1',
          name: 'Duplicate C1',
          rankOrder: 5,
        }),
      )).status,
    ).toBe(409);

    // Delete referenced level -> 409; unreferenced level -> 200
    expect(
      (await levelDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/catalog/levels/${levelIdUsed}`, 'DELETE', 'admin'),
        { params: Promise.resolve({ id: levelIdUsed }) },
      )).status,
    ).toBe(409);
    expect(
      (await levelDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/catalog/levels/${levelIdUnused}`, 'DELETE', 'admin'),
        { params: Promise.resolve({ id: levelIdUnused }) },
      )).status,
    ).toBe(200);

    // Topic tagging & delete guard (M02.04)
    expect(
      (await tagsPut(
        buildRoleRequest('http://localhost:3001/api/v1/catalog/topics/tags', 'PUT', 'teacher', {
          examId,
          topicIds: [topicIdTagged],
        }),
      )).status,
    ).toBe(200);
    expect(
      (await topicDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/catalog/topics/${topicIdTagged}`, 'DELETE', 'teacher'),
        { params: Promise.resolve({ id: topicIdTagged }) },
      )).status,
    ).toBe(409);
    expect(
      (await topicDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/catalog/topics/${topicIdFree}`, 'DELETE', 'teacher'),
        { params: Promise.resolve({ id: topicIdFree }) },
      )).status,
    ).toBe(200);

    // Question type validation (M02.05) -> reject unknown code 422, accept supported 201
    expect(
      (await qtPost(
        buildRoleRequest('http://localhost:3001/api/v1/catalog/question-types', 'POST', 'admin', {
          code: 'essay_ai_unregistered',
          name: 'Unsupported Essay',
          scoringMethod: 'exact_match',
        }),
      )).status,
    ).toBe(422);
    expect(
      (await qtPost(
        buildRoleRequest('http://localhost:3001/api/v1/catalog/question-types', 'POST', 'admin', {
          code: 'fill_in_blank',
          name: 'Fill In Blank',
          scoringMethod: 'normalized_text',
        }),
      )).status,
    ).toBe(201);
  });

  it('M06 Media Vault: validates MIME/extension, enforces quota before presign, verifies HeadObject on confirm-upload, and blocks deleting referenced assets', async () => {
    // 1. MIME / extension schema validation
    expect(
      PresignMediaUploadSchema.safeParse({
        fileName: 'banner.png',
        contentType: 'image/png',
        fileSizeBytes: 5000,
        folder: 'images',
      }).success,
    ).toBe(true);
    expect(
      PresignMediaUploadSchema.safeParse({
        fileName: 'handout.pdf',
        contentType: 'application/pdf',
        fileSizeBytes: 12000,
        folder: 'documents',
      }).success,
    ).toBe(true);
    expect(
      PresignMediaUploadSchema.safeParse({
        fileName: 'evil.svg',
        contentType: 'image/png',
        fileSizeBytes: 1000,
        folder: 'images',
      }).success,
    ).toBe(false);

    const usedAssetId = '00000000-0000-4000-8500-000000000001';
    const draftAssetId = '00000000-0000-4000-8500-000000000002';
    const orphanAssetId = '00000000-0000-4000-8500-000000000003';

    mockAdminQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      const n = sql.replace(/\s+/g, ' ').trim();
      if (n.includes('AS used_bytes FROM assets')) {
        return { rows: [{ used_bytes: '45000' }] };
      }
      if (n.startsWith('INSERT INTO assets') && n.includes("VALUES ($1, $2, $3, $4, 'pending'")) {
        return { rows: [{ id: orphanAssetId }] };
      }
      if (n.startsWith('INSERT INTO assets') && n.includes("VALUES ($1, $2, $3, $4, 'verified'")) {
        return {
          rows: [
            {
              id: orphanAssetId,
              asset_type: params[0],
              storage_path: params[1],
              file_size_bytes: params[2],
              duration_seconds: null,
              mime_type: params[3],
              upload_status: 'verified',
              sha256_checksum: params[4],
              uploaded_by: params[5],
              original_filename: params[6],
              verified_at: new Date(),
              created_at: new Date(),
              updated_at: new Date(),
            },
          ],
        };
      }
      if (n.startsWith('SELECT id, storage_path, asset_type FROM assets WHERE id = $1')) {
        const id = String(params[0]);
        if (id === usedAssetId) return { rows: [{ id, storage_path: '/audio/osd-b2/teil1.mp3', asset_type: 'audio_mp3' }] };
        if (id === draftAssetId) return { rows: [{ id, storage_path: '/media/documents/guide.pdf', asset_type: 'document_pdf' }] };
        if (id === orphanAssetId) return { rows: [{ id, storage_path: '/media/images/orphan.png', asset_type: 'image_png' }] };
        return { rows: [] };
      }
      if (n.includes('FROM stimuli st JOIN sections sc')) {
        if (n.includes('WHERE st.asset_id = $1')) {
          return params[0] === usedAssetId
            ? { rows: [{ id: 'stim-1', exam_slug: 'osd-b2-test-01', section_title: 'Hören Teil 1' }] }
            : { rows: [] };
        }
        return { rows: [{ asset_id: usedAssetId, stimulus_id: 'stim-1', exam_slug: 'osd-b2-test-01', section_title: 'Hören Teil 1' }] };
      }
      if (n.includes('FROM admin_exam_drafts WHERE payload::text ILIKE')) {
        const pathArg = String(params[0] ?? '');
        if (pathArg.includes('guide.pdf')) {
          return { rows: [{ id: 'draft-1', slug: 'osd-b2-draft-09', title: 'Draft 09' }] };
        }
        return { rows: [] };
      }
      if (n.includes('SELECT id, asset_type, storage_path')) {
        return {
          rows: [
            {
              id: usedAssetId,
              asset_type: 'audio_mp3',
              storage_path: '/audio/osd-b2/teil1.mp3',
              file_size_bytes: 20000,
              duration_seconds: 120,
              mime_type: 'audio/mpeg',
              upload_status: 'verified',
              sha256_checksum: 'etag-audio',
              uploaded_by: 'teacher@shd.edu.vn',
              original_filename: 'teil1.mp3',
              verified_at: new Date(),
              created_at: new Date(),
              updated_at: new Date(),
            },
            {
              id: orphanAssetId,
              asset_type: 'image_png',
              storage_path: '/media/images/orphan.png',
              file_size_bytes: 5000,
              duration_seconds: null,
              mime_type: 'image/png',
              upload_status: 'missing',
              sha256_checksum: null,
              uploaded_by: 'admin@shd.edu.vn',
              original_filename: 'orphan.png',
              verified_at: null,
              created_at: new Date(),
              updated_at: new Date(),
            },
          ],
        };
      }
      if (n.includes('SELECT id, slug, title, payload::text AS payload_text FROM admin_exam_drafts')) {
        return { rows: [] };
      }
      return { rows: [] };
    });

    const { POST: presignPost } = await import('../app/api/v1/media/presign-upload/route');
    const { POST: confirmPost } = await import('../app/api/v1/media/confirm-upload/route');
    const { DELETE: mediaDelete } = await import('../app/api/v1/media/[id]/route');
    const { GET: mediaListGet } = await import('../app/api/v1/media/route');

    // Quota check blocks presign BEFORE returning URL
    process.env.R2_STORAGE_QUOTA_BYTES = '50000';
    const quotaExceeded = await presignPost(
      buildRoleRequest('http://localhost:3001/api/v1/media/presign-upload', 'POST', 'teacher', {
        fileName: 'big.pdf',
        contentType: 'application/pdf',
        fileSizeBytes: 10000,
        folder: 'documents',
      }),
    );
    expect(quotaExceeded.status).toBe(409);

    process.env.R2_STORAGE_QUOTA_BYTES = '5000000';
    const presignOk = await presignPost(
      buildRoleRequest('http://localhost:3001/api/v1/media/presign-upload', 'POST', 'teacher', {
        fileName: 'handout.pdf',
        contentType: 'application/pdf',
        fileSizeBytes: 10000,
        folder: 'documents',
      }),
    );
    expect(presignOk.status).toBe(200);

    // Confirm upload fails 404 when R2 HeadObject returns NotFound (NO fake verified)
    mockS3Send.mockRejectedValueOnce(Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }));
    const confirmMissing = await confirmPost(
      buildRoleRequest('http://localhost:3001/api/v1/media/confirm-upload', 'POST', 'teacher', {
        assetId: orphanAssetId,
        storageKey: 'documents/handout.pdf',
      }),
    );
    expect(confirmMissing.status).toBe(404);

    // Confirm upload passes when R2 HeadObject finds real object
    mockS3Send.mockResolvedValueOnce({
      ContentLength: 10240,
      ContentType: 'application/pdf',
      ETag: '"abc123def456"',
    });
    const confirmOk = await confirmPost(
      buildRoleRequest('http://localhost:3001/api/v1/media/confirm-upload', 'POST', 'teacher', {
        assetId: orphanAssetId,
        storageKey: 'documents/handout.pdf',
      }),
    );
    expect(confirmOk.status).toBe(200);
    const confirmJson = (await confirmOk.json()) as { asset: { uploadStatus: string; assetType: string } };
    expect(confirmJson.asset.uploadStatus).toBe('verified');
    expect(confirmJson.asset.assetType).toBe('document_pdf');

    // DELETE protection: referenced in stimuli (409), referenced in draft (409), orphan (200), advisor/auditor (403)
    expect(
      (await mediaDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/media/${orphanAssetId}`, 'DELETE', 'advisor'),
        { params: Promise.resolve({ id: orphanAssetId }) },
      )).status,
    ).toBe(403);
    expect(
      (await mediaDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/media/${orphanAssetId}`, 'DELETE', 'auditor'),
        { params: Promise.resolve({ id: orphanAssetId }) },
      )).status,
    ).toBe(403);
    expect(
      (await mediaDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/media/${usedAssetId}`, 'DELETE', 'admin'),
        { params: Promise.resolve({ id: usedAssetId }) },
      )).status,
    ).toBe(409);
    expect(
      (await mediaDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/media/${draftAssetId}`, 'DELETE', 'teacher'),
        { params: Promise.resolve({ id: draftAssetId }) },
      )).status,
    ).toBe(409);
    expect(
      (await mediaDelete(
        buildRoleRequest(`http://localhost:3001/api/v1/media/${orphanAssetId}`, 'DELETE', 'teacher'),
        { params: Promise.resolve({ id: orphanAssetId }) },
      )).status,
    ).toBe(200);

    // Media list & orphan/missing stats (M06.04)
    expect((await mediaListGet(buildRoleRequest('http://localhost:3001/api/v1/media', 'GET', 'advisor'))).status).toBe(403);
    const listRes = await mediaListGet(buildRoleRequest('http://localhost:3001/api/v1/media', 'GET', 'auditor'));
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      items: Array<{ id: string; isOrphan: boolean; uploadStatus: string }>;
      summary: { orphanCount: number; missingOrFailedCount: number; usedBytes: number };
    };
    expect(listJson.summary.orphanCount).toBe(1);
    expect(listJson.summary.missingOrFailedCount).toBe(1);
    expect(listJson.summary.usedBytes).toBe(20000);
  });

  it('renders CatalogClient and MediaVaultClient SSR cleanly for manager and read-only auditor', () => {
    const catalogHtml = renderToStaticMarkup(
      <CatalogClient
        initialData={{
          levels: [
            { id: '1', code: 'B1', name: 'B1', rankOrder: 3, isActive: true, description: null, examCount: 15, updatedAt: '2026-12-01T00:00:00.000Z' },
          ],
          tracks: [],
          standards: [],
          skills: [],
          topics: [],
          questionTypes: [],
          exams: [],
          supportedQuestionTypeCodes: ['multiple_choice', 'fill_in_blank'],
          auditLogs: [],
        }}
        currentUser={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
      />,
    );
    expect(catalogHtml).toContain('Danh mục Học tập &amp; Chuẩn hóa Dữ liệu');
    expect(catalogHtml).not.toContain('M02 · ');
    expect(catalogHtml).not.toContain('PostgreSQL');
    expect(catalogHtml).not.toContain('admin_audit_logs');
    expect(catalogHtml).not.toContain('super_admin');
    expect(catalogHtml).toContain('Trình độ CEFR');
    expect(catalogHtml).toContain('Thêm Trình độ');

    const auditorCatalogHtml = renderToStaticMarkup(
      <CatalogClient
        initialData={{
          levels: [],
          tracks: [],
          standards: [],
          skills: [],
          topics: [],
          questionTypes: [],
          exams: [],
          supportedQuestionTypeCodes: ['multiple_choice'],
          auditLogs: [],
        }}
        currentUser={{ email: 'auditor@shd.edu.vn', name: 'Auditor', role: 'auditor' }}
      />,
    );
    expect(auditorCatalogHtml).toContain('Chế độ Chỉ đọc');
    expect(auditorCatalogHtml).not.toContain('Thêm Trình độ');

    const mediaHtml = renderToStaticMarkup(
      <MediaVaultClient
        initialData={{
          items: [
            {
              id: 'm1',
              assetType: 'audio_mp3',
              storagePath: '/audio/osd-b1/track1.mp3',
              storageKey: 'osd-b1/track1.mp3',
              fileSizeBytes: 102400,
              durationSeconds: 60,
              mimeType: 'audio/mpeg',
              uploadStatus: 'verified',
              sha256Checksum: 'deadbeef1234',
              uploadedBy: 'teacher@shd.edu.vn',
              originalFilename: 'track1.mp3',
              verifiedAt: '2026-12-01T00:00:00.000Z',
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
              previewUrl: 'http://localhost:3000/api/v1/media/stream?path=%2Faudio%2Fosd-b1%2Ftrack1.mp3',
              referenceCount: 0,
              references: [],
              isOrphan: true,
            },
          ],
          summary: {
            quotaBytes: 5_000_000_000,
            usedBytes: 102400,
            usagePct: 0,
            totalCount: 1,
            verifiedCount: 1,
            pendingCount: 0,
            missingOrFailedCount: 0,
            orphanCount: 1,
            byType: { audio: { count: 1, bytes: 102400 }, image: { count: 0, bytes: 0 }, documentPdf: { count: 0, bytes: 0 } },
            r2Configured: true,
          },
          auditLogs: [],
        }}
        currentUser={ADMIN_ROLE_DEFINITIONS.teacher.defaultUser}
      />,
    );
    expect(mediaHtml).toContain('Kho Tài Nguyên Media');
    expect(mediaHtml).toContain('Tải tài nguyên');
    expect(mediaHtml).not.toContain('M06 · ');
    expect(mediaHtml).toContain('track1.mp3');
    expect(mediaHtml).toContain('<audio');
    expect(mediaHtml).toContain('Chưa gắn đề');
  });
});
