'use client';

import { CheckCircle2, FolderOpen, FileAudio, Loader2, UploadCloud } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import type { AllowedAudioFolder } from '../../lib/media-presign';

interface VaultAudioOption {
  id: string;
  storagePath: string;
  originalFilename: string | null;
  fileSizeBytes: number;
  previewUrl: string;
}

export function R2AudioDropzone({
  audioUrl,
  defaultFolder,
  onChangeAudioUrl,
}: {
  audioUrl: string;
  defaultFolder: AllowedAudioFolder;
  onChangeAudioUrl: (nextUrl: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [folder, setFolder] = useState<AllowedAudioFolder>(defaultFolder);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [loadingVault, setLoadingVault] = useState(false);
  const [vaultItems, setVaultItems] = useState<VaultAudioOption[]>([]);

  async function loadVerifiedAudioVault() {
    if (vaultOpen) {
      setVaultOpen(false);
      return;
    }
    setVaultOpen(true);
    setLoadingVault(true);
    try {
      const res = await fetch('/api/v1/media?type=audio_mp3&status=verified', { cache: 'no-store' });
      const data = (await res.json()) as { items?: VaultAudioOption[] };
      setVaultItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setVaultItems([]);
    } finally {
      setLoadingVault(false);
    }
  }

  async function uploadFile(file: File) {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!file.name.toLowerCase().endsWith('.mp3')) {
      setErrorMsg('Chỉ hỗ trợ định dạng âm thanh .mp3.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('Dung lượng file vượt quá giới hạn tối đa 25 MB.');
      return;
    }

    setUploading(true);
    setProgress(5);

    try {
      const presignRes = await fetch('/api/v1/media/presign-upload', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          contentType: 'audio/mpeg',
          fileSizeBytes: file.size,
          folder,
        }),
      });

      const presignData = (await presignRes.json()) as {
        assetId?: string | null;
        uploadUrl?: string;
        storageKey?: string;
        audioUrl?: string;
        previewUrl?: string;
        headers?: Record<string, string>;
        detail?: string;
      };

      if (!presignRes.ok || !presignData.uploadUrl || !presignData.audioUrl) {
        setErrorMsg(presignData.detail ?? 'Không thể xin Presigned URL từ server.');
        setUploading(false);
        setProgress(0);
        return;
      }

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', presignData.uploadUrl!);
        xhr.setRequestHeader('Content-Type', 'audio/mpeg');
        if (presignData.headers?.['Cache-Control']) {
          xhr.setRequestHeader('Cache-Control', presignData.headers['Cache-Control']);
        }
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
            setProgress(pct);
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(`R2 trả về mã HTTP ${xhr.status}`));
          }
        };
        xhr.onerror = () => {
          reject(
            new Error(
              'Không thể upload trực tiếp lên R2 (kiểm tra CORS bucket Cloudflare R2 cho origin Admin hoặc điền path R2 thủ công bên dưới).',
            ),
          );
        };
        xhr.send(file);
      });

      setProgress(100);
      if (presignData.storageKey) {
        try {
          await fetch('/api/v1/media/confirm-upload', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              ...(presignData.assetId ? { assetId: presignData.assetId } : {}),
              storageKey: presignData.storageKey,
              originalFilename: file.name,
            }),
          });
        } catch {
          // Non-fatal: admin can re-verify from /media vault
        }
      }
      onChangeAudioUrl(presignData.audioUrl);
      setPreviewUrl(presignData.previewUrl ?? null);
      setStatusMsg(`Đã tải lên Cloudflare R2: ${presignData.storageKey}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi upload file lên R2.');
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void uploadFile(file);
    }
  }

  const playablePreview = previewUrl || (audioUrl.startsWith('http') ? audioUrl : null);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700">
          <FileAudio className="h-4 w-4 text-[#da2527]" />
          <span>Upload Audio MP3 trực tiếp lên Cloudflare R2</span>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <span>Thư mục R2:</span>
          <select
            value={folder}
            onChange={(e) => setFolder(e.target.value as AllowedAudioFolder)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 outline-none focus:border-[#da2527]"
          >
            <option value="osd-b2">osd-b2/</option>
            <option value="osd-b1">osd-b1/</option>
            <option value="goethe-b1">goethe-b1/</option>
            <option value="diktat">diktat/</option>
            <option value="custom">custom/</option>
          </select>
        </label>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-all ${
          dragging
            ? 'border-[#da2527] bg-rose-50/70'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".mp3,audio/mpeg"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadFile(file);
            e.target.value = '';
          }}
        />
        {uploading ? (
          <Loader2 className="h-7 w-7 animate-spin text-[#da2527]" />
        ) : (
          <UploadCloud className="h-7 w-7 text-slate-400" />
        )}
        <p className="mt-2 text-sm font-bold text-slate-800">
          {uploading ? `Đang đẩy file lên R2 (${progress}%)...` : 'Kéo thả file .mp3 vào đây hoặc bấm để chọn'}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          Định dạng: MP3 (`audio/mpeg`) · Tối đa 25 MB · Presigned PUT trực tiếp
        </p>
      </div>

      {uploading && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full bg-[#da2527] transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </p>
      )}

      {playablePreview && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Nghe thử trực tiếp từ R2
          </p>
          <audio controls src={playablePreview} className="w-full" />
        </div>
      )}

      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-700">
            Đường dẫn Audio chuẩn lưu vào đề (hoặc chọn file đã xác minh từ R2 Media Vault)
          </label>
          <button
            type="button"
            onClick={() => void loadVerifiedAudioVault()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>{vaultOpen ? 'Đóng Kho R2' : 'Chọn từ Kho R2 (/media)'}</span>
          </button>
        </div>
        <input
          value={audioUrl}
          onChange={(e) => onChangeAudioUrl(e.target.value)}
          placeholder="/audio/osd-b2/test-01-teil-1.mp3"
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs outline-none focus:border-[#da2527]"
        />
        {vaultOpen && (
          <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2">
            {loadingVault ? (
              <p className="py-2 text-center text-xs text-slate-500">Đang tải audio verified từ Kho R2...</p>
            ) : vaultItems.length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-500">Chưa có tệp audio_mp3 trạng thái verified nào trong Kho /media.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {vaultItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-mono font-bold text-slate-800">{item.storagePath}</p>
                      {item.originalFilename && (
                        <p className="truncate text-[11px] text-slate-500">{item.originalFilename}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeAudioUrl(item.storagePath);
                        setPreviewUrl(item.previewUrl);
                        setVaultOpen(false);
                        setStatusMsg(`Đã gắn audio verified: ${item.storagePath}`);
                      }}
                      className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#da2527]"
                    >
                      Chọn
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
