'use client';

import { CheckCircle2, FileAudio, Loader2, UploadCloud } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import type { AllowedAudioFolder } from '../../lib/media-presign';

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
        <label className="mb-1 block text-xs font-bold text-slate-700">
          Đường dẫn Audio chuẩn lưu vào đề (có thể nhập thủ công nếu đã upload R2 sẵn)
        </label>
        <input
          value={audioUrl}
          onChange={(e) => onChangeAudioUrl(e.target.value)}
          placeholder="/audio/osd-b2/test-01-teil-1.mp3"
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs outline-none focus:border-[#da2527]"
        />
      </div>
    </div>
  );
}
