'use client';

import {
  CheckCircle2,
  Copy,
  FileText,
  HardDrive,
  History,
  Image as ImageIcon,
  Music,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { AllowedMediaFolder } from '../lib/media-presign';
import { hasPermission } from '../lib/permissions';
import type { AdminUser } from '../lib/roles';
import type { MediaAssetItem, MediaVaultPayload } from '../lib/server/media-service';
import {
  AuditHistoryDrawer,
  ConfirmModal,
  DataTable,
  ErrorBanner,
  FilterBar,
  StatusBadge,
  type DataTableColumn,
  type StatusTone,
} from './ui';

type MediaTabKey = 'all' | 'audio' | 'image' | 'document_pdf' | 'audit';

const STATUS_TONE: Record<MediaAssetItem['uploadStatus'], StatusTone> = {
  verified: 'success',
  pending: 'warning',
  missing: 'danger',
  failed: 'danger',
};

const STATUS_LABEL: Record<MediaAssetItem['uploadStatus'], string> = {
  verified: 'Đã xác minh R2',
  pending: 'Chờ xác minh',
  missing: 'Thiếu trên R2',
  failed: 'Lỗi upload',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function MediaVaultClient({
  initialData,
  currentUser,
}: {
  initialData: MediaVaultPayload;
  currentUser: AdminUser;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [data, setData] = useState<MediaVaultPayload>(initialData);
  const [activeTab, setActiveTab] = useState<MediaTabKey>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [uploadFolder, setUploadFolder] = useState<AllowedMediaFolder>('osd-b2');
  const [busy, setBusy] = useState(false);
  const [uploadingPct, setUploadingPct] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MediaAssetItem | null>(null);
  const [previewImageItem, setPreviewImageItem] = useState<MediaAssetItem | null>(null);

  const canUpload = hasPermission(currentUser.role, 'media:presign');
  const canDelete = hasPermission(currentUser.role, 'media:manage');

  async function refreshList() {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/media', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as (MediaVaultPayload & { detail?: string }) | null;
      if (!res.ok || !json) throw new Error(json?.detail ?? 'Không thể tải danh sách Media.');
      setData(json);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tải kho Media.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(file: File) {
    setErrorMsg(null);
    setNotice(null);
    setUploadingPct(5);
    try {
      const contentType =
        file.type ||
        (file.name.toLowerCase().endsWith('.mp3')
          ? 'audio/mpeg'
          : file.name.toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : file.name.toLowerCase().endsWith('.png')
              ? 'image/png'
              : file.name.toLowerCase().endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg');

      const presignRes = await fetch('/api/v1/media/presign-upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          contentType,
          fileSizeBytes: file.size,
          folder: uploadFolder,
        }),
      });
      const presignJson = (await presignRes.json().catch(() => null)) as {
        assetId?: string | null;
        uploadUrl?: string;
        storageKey?: string;
        headers?: Record<string, string>;
        detail?: string;
      } | null;

      if (!presignRes.ok || !presignJson?.uploadUrl || !presignJson?.storageKey) {
        throw new Error(presignJson?.detail ?? 'Không thể xin Presigned URL từ server.');
      }

      setUploadingPct(35);
      const putRes = await fetch(presignJson.uploadUrl, {
        method: 'PUT',
        headers: presignJson.headers ?? { 'Content-Type': contentType },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Tải trực tiếp lên Cloudflare R2 thất bại (HTTP ${putRes.status}).`);
      }

      setUploadingPct(80);
      const confirmRes = await fetch('/api/v1/media/confirm-upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(presignJson.assetId ? { assetId: presignJson.assetId } : {}),
          storageKey: presignJson.storageKey,
          originalFilename: file.name,
        }),
      });
      const confirmJson = (await confirmRes.json().catch(() => null)) as { detail?: string } | null;
      if (!confirmRes.ok) {
        throw new Error(confirmJson?.detail ?? 'Xác minh HeadObject trên R2 thất bại.');
      }

      setUploadingPct(null);
      setNotice(`Đã tải lên & xác minh HeadObject thành công: ${presignJson.storageKey}`);
      await refreshList();
    } catch (err) {
      setUploadingPct(null);
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi upload tài nguyên.');
    }
  }

  async function handleVerifyHeadObject(item: MediaAssetItem) {
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/media/confirm-upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          assetId: item.id,
          storageKey: item.storageKey,
          originalFilename: item.originalFilename ?? undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) throw new Error(json?.detail ?? 'Xác minh HeadObject thất bại.');
      setNotice(`Đã xác minh tồn tại trên R2: ${item.storagePath}`);
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi kiểm tra R2.');
      await refreshList();
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/media/${deleteTarget.id}`, { method: 'DELETE' });
      const json = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) throw new Error(json?.detail ?? 'Không thể xóa tài nguyên.');
      setNotice(`Đã xóa "${deleteTarget.storagePath}" khỏi kho Media.`);
      setDeleteTarget(null);
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Xóa thất bại.');
      setDeleteTarget(null);
      setBusy(false);
    }
  }

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.items.filter((item) => {
      if (activeTab === 'audio' && item.assetType !== 'audio_mp3') return false;
      if (activeTab === 'image' && !item.assetType.startsWith('image_')) return false;
      if (activeTab === 'document_pdf' && item.assetType !== 'document_pdf') return false;
      if (
        activeTab === 'audit' &&
        !item.isOrphan &&
        item.uploadStatus !== 'pending' &&
        item.uploadStatus !== 'missing' &&
        item.uploadStatus !== 'failed'
      ) {
        return false;
      }
      if (statusFilter === 'orphan' && !item.isOrphan) return false;
      if (statusFilter !== 'all' && statusFilter !== 'orphan' && item.uploadStatus !== statusFilter) {
        return false;
      }
      if (q) {
        return (
          item.storagePath.toLowerCase().includes(q) ||
          (item.originalFilename ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.items, activeTab, statusFilter, query]);

  const columns: DataTableColumn<MediaAssetItem>[] = [
    {
      key: 'asset',
      header: 'Tài nguyên & Đường dẫn',
      render: (item) => (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {item.assetType === 'audio_mp3' ? (
              <Music className="h-4 w-4 text-[#da2527]" />
            ) : item.assetType === 'document_pdf' ? (
              <FileText className="h-4 w-4 text-indigo-600" />
            ) : (
              <ImageIcon className="h-4 w-4 text-emerald-600" />
            )}
            <span className="font-bold text-slate-900">
              {item.originalFilename ?? item.storageKey.split('/').pop() ?? item.storagePath}
            </span>
          </div>
          <p className="font-mono text-[11px] text-slate-500">{item.storagePath}</p>
        </div>
      ),
    },
    {
      key: 'preview',
      header: 'Nghe thử / Xem trước',
      render: (item) => {
        if (item.assetType === 'audio_mp3') {
          return (
            <audio
              controls
              preload="none"
              src={item.previewUrl}
              className="h-8 w-52 max-w-full"
            />
          );
        }
        if (item.assetType.startsWith('image_')) {
          return (
            <button
              type="button"
              onClick={() => setPreviewImageItem(item)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Xem ảnh</span>
            </button>
          );
        }
        return (
          <StatusBadge label="Tài liệu PDF" tone="info" />
        );
      },
    },
    {
      key: 'size',
      header: 'Dung lượng',
      align: 'right',
      render: (item) => <span className="font-semibold text-slate-700">{formatBytes(item.fileSizeBytes)}</span>,
    },
    {
      key: 'status',
      header: 'Xác minh R2',
      render: (item) => (
        <div className="space-y-1">
          <StatusBadge dot label={STATUS_LABEL[item.uploadStatus]} tone={STATUS_TONE[item.uploadStatus]} />
          {item.sha256Checksum && (
            <p className="font-mono text-[10px] text-slate-400">
              tag: {item.sha256Checksum.slice(0, 12)}…
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'refs',
      header: 'Tham chiếu Đề / Nháp',
      render: (item) =>
        item.isOrphan ? (
          <StatusBadge label="Orphan (chưa gắn đề)" tone="neutral" />
        ) : (
          <div className="space-y-0.5">
            <StatusBadge label={`Đang dùng (${item.referenceCount})`} tone="info" />
            <p className="max-w-xs truncate text-[11px] text-slate-500">
              {item.references.map((r) => r.label).join(', ')}
            </p>
          </div>
        ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (item) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(item.storagePath);
              setNotice(`Đã sao chép đường dẫn ${item.storagePath}`);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
          {canUpload && item.uploadStatus !== 'verified' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleVerifyHeadObject(item)}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>HeadObject</span>
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteTarget(item)}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-[#da2527] hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M06 · Kho Tài Nguyên Cloudflare R2 ({currentUser.role})
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Audio R2, Hình ảnh, Tài liệu PDF &amp; Kiểm soát Orphan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload qua Presigned PUT URL, xác minh tồn tại bằng <code className="text-xs">HeadObject</code> R2 và khóa xóa (<code className="text-xs">409 Conflict</code>) nếu tệp đang gắn vào đề thi/bản nháp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            dot
            tone={data.summary.r2Configured ? 'success' : 'warning'}
            label={data.summary.r2Configured ? 'R2 S3 Đã cấu hình' : 'Thiếu cấu hình R2'}
          />
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-4 w-4" />
            <span>Nhật ký Media ({data.auditLogs.length})</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshList()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Quota & Health Summary (M06.04) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Dung lượng sử dụng / Quota</span>
            <HardDrive className="h-4 w-4 text-[#da2527]" />
          </div>
          <p className="mt-2 text-xl font-black text-slate-900">
            {formatBytes(data.summary.usedBytes)} / {formatBytes(data.summary.quotaBytes)}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-[#da2527]" style={{ width: `${data.summary.usagePct}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Audio: {data.summary.byType.audio.count} · Ảnh: {data.summary.byType.image.count} · PDF: {data.summary.byType.documentPdf.count}
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Đã xác minh HeadObject</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">
            {data.summary.verifiedCount} / {data.summary.totalCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Sẵn sàng nhúng vào đề thi &amp; CMS</p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Chờ xác minh / Lỗi R2</p>
          <p className="mt-2 text-2xl font-black text-amber-700">
            {data.summary.pendingCount + data.summary.missingOrFailedCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data.summary.pendingCount} pending · {data.summary.missingOrFailedCount} missing/failed
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Tài nguyên Mồ côi (Orphan)</p>
          <p className="mt-2 text-2xl font-black text-slate-900">{data.summary.orphanCount}</p>
          <p className="mt-1 text-[11px] text-slate-500">Chưa tham chiếu từ stimuli hay bản nháp</p>
        </article>
      </section>

      {/* Upload Box */}
      {canUpload && (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Tải tài nguyên lên Cloudflare R2 (MP3 / PNG / JPG / WebP / PDF)
              </h2>
              <p className="text-xs text-slate-500">
                Server kiểm tra định dạng + quota trước khi cấp Presigned PUT URL và tự động gọi <code className="font-mono">confirm-upload</code> sau PUT.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Thư mục lưu trên R2"
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value as AllowedMediaFolder)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <option value="osd-b1">osd-b1/</option>
                <option value="osd-b2">osd-b2/</option>
                <option value="goethe-b1">goethe-b1/</option>
                <option value="diktat">diktat/</option>
                <option value="images">images/</option>
                <option value="documents">documents/</option>
                <option value="custom">custom/</option>
              </select>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.png,.jpg,.jpeg,.webp,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleFileUpload(file);
                }}
              />
              <button
                type="button"
                disabled={uploadingPct !== null || busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20] disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                <span>{uploadingPct !== null ? `Đang tải (${uploadingPct}%)...` : 'Chọn tệp & Upload R2'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {errorMsg && <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />}
      {notice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'all', label: 'Tất cả tài nguyên' },
            { key: 'audio', label: 'M06.01 · Audio R2' },
            { key: 'image', label: 'M06.02 · Hình ảnh' },
            { key: 'document_pdf', label: 'M06.03 · Tài liệu PDF' },
            { key: 'audit', label: 'M06.04 · Orphan & File lỗi' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-2xl border px-3.5 py-2 text-xs font-bold transition-colors ${
              activeTab === tab.key
                ? 'border-[#da2527] bg-rose-50 text-[#da2527]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <FilterBar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Tìm theo đường dẫn hoặc tên tệp..."
        filters={[
          {
            key: 'status',
            label: 'Trạng thái R2',
            value: statusFilter,
            options: [
              { value: 'all', label: 'Mọi trạng thái' },
              { value: 'verified', label: 'Đã xác minh R2' },
              { value: 'pending', label: 'Chờ xác minh' },
              { value: 'missing', label: 'Thiếu trên R2' },
              { value: 'orphan', label: 'Chưa gắn đề (Orphan)' },
            ],
            onChange: setStatusFilter,
          },
        ]}
        onReset={() => {
          setQuery('');
          setStatusFilter('all');
        }}
      />

      <DataTable
        columns={columns}
        rows={filteredItems}
        rowKey={(r) => r.id}
        emptyTitle="Chưa có tệp tài nguyên phù hợp"
        emptyDescription="Thử chọn bộ lọc khác hoặc upload tệp MP3, PNG, JPG, WebP, PDF lên Cloudflare R2."
      />

      {previewImageItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-extrabold text-slate-900">{previewImageItem.originalFilename ?? previewImageItem.storagePath}</p>
              <button
                type="button"
                onClick={() => setPreviewImageItem(null)}
                className="rounded-xl border border-slate-200 px-3 py-1 text-xs font-bold"
              >
                Đóng
              </button>
            </div>
            <img src={previewImageItem.previewUrl} alt={previewImageItem.storagePath} className="max-h-80 w-full rounded-xl bg-slate-100 object-contain" />
            <p className="font-mono text-xs text-slate-500">{previewImageItem.storagePath}</p>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa tài nguyên Media"
        description={
          deleteTarget
            ? `Bạn muốn xóa "${deleteTarget.storagePath}"? Nếu tài nguyên đang gắn vào stimuli hoặc bản nháp đề thi, server sẽ chặn bằng 409 Conflict.`
            : ''
        }
        confirmLabel="Xóa tài nguyên"
        tone="danger"
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title="Nhật ký thao tác Kho Tài Nguyên Media"
        items={data.auditLogs.map((l) => ({
          id: l.id,
          action: l.action,
          actorEmail: l.actorEmail,
          actorRole: l.actorRole,
          createdAt: l.createdAt,
          targetType: l.targetType,
          targetId: l.targetId,
          summary: JSON.stringify(l.metadata),
        }))}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
