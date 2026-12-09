'use client';

import {
  Copy,
  FileText,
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
  EmptyState,
  ErrorBanner,
  FilterBar,
  MetricStrip,
  StatusBadge,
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
  verified: 'Đã xác minh',
  pending: 'Chờ xác minh',
  missing: 'Thiếu tệp',
  failed: 'Lỗi tải lên',
};

const ASSET_FORMAT_LABEL: Record<MediaAssetItem['assetType'], string> = {
  audio_mp3: 'MP3',
  image_png: 'PNG',
  image_jpg: 'JPG',
  image_webp: 'WebP',
  document_pdf: 'PDF',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateShort(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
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
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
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
        throw new Error(presignJson?.detail ?? 'Không thể xin liên kết tải lên.');
      }

      setUploadingPct(35);
      const putRes = await fetch(presignJson.uploadUrl, {
        method: 'PUT',
        headers: presignJson.headers ?? { 'Content-Type': contentType },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Tải trực tiếp lên kho lưu trữ thất bại (HTTP ${putRes.status}).`);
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
        throw new Error(confirmJson?.detail ?? 'Xác minh tệp trên kho lưu trữ thất bại.');
      }

      setUploadingPct(null);
      setNotice(`Đã tải lên và xác minh thành công: ${presignJson.storageKey}`);
      await refreshList();
    } catch (err) {
      setUploadingPct(null);
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tải lên tài nguyên.');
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
      if (!res.ok) throw new Error(json?.detail ?? 'Xác minh tồn tại tệp thất bại.');
      setNotice(`Đã xác minh tồn tại trên R2: ${item.storagePath}`);
      await refreshList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi kiểm tra kho R2.');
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
      if (selectedAssetId === deleteTarget.id) setSelectedAssetId(null);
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

  const tabs: Array<{ key: MediaTabKey; label: string; count: number }> = [
    { key: 'all', label: 'Tất cả tài nguyên', count: data.items.length },
    { key: 'audio', label: 'Audio', count: data.summary.byType.audio.count },
    { key: 'image', label: 'Hình ảnh', count: data.summary.byType.image.count },
    { key: 'document_pdf', label: 'Tài liệu PDF', count: data.summary.byType.documentPdf.count },
    {
      key: 'audit',
      label: 'Chưa gắn đề & Lỗi',
      count: data.items.filter((i) => i.isOrphan || i.uploadStatus !== 'verified').length,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Directus Single-Row Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              Kho Tài Nguyên Media
            </h1>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 text-xs font-medium text-[#6B7280] tabular-nums">
              {data.summary.totalCount} tài nguyên
            </span>
            <StatusBadge
              dot
              tone={data.summary.r2Configured ? 'success' : 'warning'}
              label={data.summary.r2Configured ? 'R2 Sẵn sàng' : 'Thiếu cấu hình R2'}
            />
          </div>
          <p className="text-xs text-[#6B7280]">
            Lưu trữ tập trung Audio, hình ảnh và PDF phục vụ đề thi và bài học; bảo vệ tự động các tệp đang được sử dụng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] tabular-nums"
          >
            <History className="h-3.5 w-3.5 text-[#6B7280]" />
            <span>Nhật ký ({data.auditLogs.length})</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshList()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#6B7280] ${busy ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          {canUpload && (
            <>
              <select
                aria-label="Thư mục lưu trên R2"
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value as AllowedMediaFolder)}
                className="h-9 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 text-xs font-medium text-[#374151] outline-none focus:border-[#DA2527] focus:bg-white"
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
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DA2527] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b81e20] disabled:opacity-50"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span>{uploadingPct !== null ? `Đang tải (${uploadingPct}%)...` : 'Tải tài nguyên'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stripe-style Metric Strip */}
      <MetricStrip
        items={[
          {
            label: 'Dung lượng sử dụng / Quota',
            value: `${formatBytes(data.summary.usedBytes)} / ${formatBytes(data.summary.quotaBytes)}`,
            sub: (
              <div className="space-y-1.5 pt-0.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#DA2527]"
                    style={{ width: `${data.summary.usagePct}%` }}
                  />
                </div>
                <p>
                  Audio: {data.summary.byType.audio.count} · Ảnh: {data.summary.byType.image.count} · PDF:{' '}
                  {data.summary.byType.documentPdf.count}
                </p>
              </div>
            ),
          },
          {
            label: 'Đã xác minh lưu trữ',
            value: `${data.summary.verifiedCount} / ${data.summary.totalCount}`,
            sub: 'Sẵn sàng dùng cho đề thi & bài học',
          },
          {
            label: 'Chờ xác minh / Lỗi tệp',
            value: data.summary.pendingCount + data.summary.missingOrFailedCount,
            tone:
              data.summary.pendingCount + data.summary.missingOrFailedCount > 0
                ? 'danger'
                : 'default',
            sub: `${data.summary.pendingCount} chờ xác minh · ${data.summary.missingOrFailedCount} thiếu/lỗi`,
          },
          {
            label: 'Tài nguyên chưa gắn đề',
            value: data.summary.orphanCount,
            sub: 'Có thể dọn dẹp nếu không sử dụng',
          },
        ]}
      />

      {errorMsg && <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs font-medium text-[#111827]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium text-[#6B7280] hover:text-[#111827]"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Underline Tabs */}
      <div className="flex flex-wrap gap-5 border-b border-[#E5E7EB]">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-xs transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#DA2527] font-semibold text-[#111827]'
                  : 'border-transparent font-medium text-[#6B7280] hover:border-slate-300 hover:text-[#111827]'
              }`}
            >
              <span>{tab.label}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-[#6B7280] tabular-nums">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <FilterBar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Tìm theo đường dẫn hoặc tên tệp..."
        filters={[
          {
            key: 'status',
            label: 'Trạng thái tệp',
            value: statusFilter,
            options: [
              { value: 'all', label: 'Mọi trạng thái' },
              { value: 'verified', label: 'Đã xác minh' },
              { value: 'pending', label: 'Chờ xác minh' },
              { value: 'missing', label: 'Thiếu tệp' },
              { value: 'orphan', label: 'Chưa gắn đề' },
            ],
            onChange: setStatusFilter,
          },
        ]}
        onReset={() => {
          setQuery('');
          setStatusFilter('all');
        }}
      />

      {/* Directus Card Grid */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="Chưa có tệp tài nguyên phù hợp"
          description="Thử chọn bộ lọc khác hoặc tải lên tệp MP3, PNG, JPG, WebP hoặc PDF."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const isSelected = selectedAssetId === item.id;
            const fileName =
              item.originalFilename ?? item.storageKey.split('/').pop() ?? item.storagePath;
            return (
              <article
                key={item.id}
                onClick={() => setSelectedAssetId(isSelected ? null : item.id)}
                className={`flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-white transition-colors ${
                  isSelected
                    ? 'border-[#DA2527] ring-1 ring-[#DA2527]/25'
                    : 'border-[#E5E7EB] hover:border-slate-300'
                }`}
              >
                {/* Compact Directus Preview */}
                <div className="flex h-32 items-center justify-center border-b border-[#E5E7EB] bg-[#FAFAFA] px-4">
                  {item.assetType === 'audio_mp3' ? (
                    <div className="flex w-full flex-col items-center gap-2">
                      <Music className="h-5 w-5 text-[#6B7280]" aria-hidden="true" />
                      <audio
                        controls
                        preload="none"
                        src={item.previewUrl}
                        onClick={(e) => e.stopPropagation()}
                        className="h-8 w-full max-w-[260px]"
                      />
                    </div>
                  ) : item.assetType.startsWith('image_') ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedAssetId(item.id);
                        setPreviewImageItem(item);
                      }}
                      className="flex h-full w-full items-center justify-center overflow-hidden"
                      title="Xem ảnh kích thước lớn"
                    >
                      <img
                        src={item.previewUrl}
                        alt={fileName}
                        className="h-full w-full object-contain"
                      />
                    </button>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-[#6B7280]">
                      <FileText className="h-6 w-6" aria-hidden="true" />
                      <span className="text-[11px] font-medium uppercase tracking-wider">
                        Tài liệu PDF
                      </span>
                    </div>
                  )}
                </div>

                {/* Metadata */}
                <div className="flex flex-1 flex-col justify-between space-y-3 p-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-xs font-semibold text-[#111827]" title={fileName}>
                        {fileName}
                      </h3>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-[#6B7280] tabular-nums">
                        {ASSET_FORMAT_LABEL[item.assetType]}
                      </span>
                    </div>
                    <p className="truncate font-mono text-[11px] text-[#6B7280]" title={item.storagePath}>
                      {item.storagePath}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-[#6B7280] tabular-nums">
                      <span>{formatBytes(item.fileSizeBytes)}</span>
                      <span>Tải lên: {formatDateShort(item.createdAt)}</span>
                    </div>
                  </div>

                  {/* Clean usage status + single row actions */}
                  <div className="space-y-2.5 border-t border-[#E5E7EB]/80 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge
                        dot
                        label={
                          item.isOrphan ? 'Chưa gắn đề' : `Đang dùng (${item.referenceCount})`
                        }
                        tone={item.isOrphan ? 'neutral' : 'success'}
                      />
                      {item.uploadStatus !== 'verified' && (
                        <StatusBadge
                          dot
                          label={STATUS_LABEL[item.uploadStatus]}
                          tone={STATUS_TONE[item.uploadStatus]}
                        />
                      )}
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(item.storagePath);
                            setNotice(`Đã sao chép đường dẫn ${item.storagePath}`);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
                        >
                          <Copy className="h-3 w-3 text-[#6B7280]" />
                          <span>Sao chép</span>
                        </button>

                        {item.assetType.startsWith('image_') && (
                          <button
                            type="button"
                            onClick={() => setPreviewImageItem(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
                          >
                            <ImageIcon className="h-3 w-3 text-[#6B7280]" />
                            <span>Xem ảnh</span>
                          </button>
                        )}

                        {canUpload && item.uploadStatus !== 'verified' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleVerifyHeadObject(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#374151] hover:bg-[#FAFAFA] whitespace-nowrap"
                          >
                            <ShieldCheck className="h-3 w-3 text-[#6B7280]" />
                            <span>Xác minh</span>
                          </button>
                        )}
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(item)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#6B7280] transition-colors hover:bg-rose-50 hover:text-[#DA2527] whitespace-nowrap"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Xóa</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewImageItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {previewImageItem.originalFilename ?? previewImageItem.storagePath}
              </p>
              <button
                type="button"
                onClick={() => setPreviewImageItem(null)}
                className="rounded-lg border border-[#E5E7EB] px-3 py-1 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA]"
              >
                Đóng
              </button>
            </div>
            <img
              src={previewImageItem.previewUrl}
              alt={previewImageItem.storagePath}
              className="max-h-80 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] object-contain"
            />
            <p className="font-mono text-xs text-[#6B7280]">{previewImageItem.storagePath}</p>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa tài nguyên Media"
        description={
          deleteTarget
            ? `Bạn muốn xóa "${deleteTarget.storagePath}"? Nếu tài nguyên đang được đề thi hoặc bản nháp sử dụng, hệ thống sẽ tự động khóa thao tác xóa.`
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
