'use client';

import type { AccountIdentity } from '@shd/contracts';
import { CheckCircle2, LockKeyhole, ShieldAlert, ShieldCheck } from 'lucide-react';
import { maskEmail } from '../../lib/account/mask-email';

const AGE_GROUP_LABELS: Record<AccountIdentity['ageGroup'], string> = {
  student_under18: 'Học sinh dưới 18 tuổi',
  university: 'Sinh viên Đại học / Cao đẳng',
  worker: 'Người đi làm',
  parent: 'Phụ huynh',
};

function formatDateVi(value: string | null | undefined): string {
  if (!value) return 'Chưa xác định';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Chưa xác định';
  return date.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function AccountSecurityCard({
  identity,
  hasVisitor,
  memberSince,
  browserEmail,
}: {
  identity: AccountIdentity | null;
  hasVisitor: boolean;
  memberSince?: string | null;
  browserEmail?: string | null;
}) {
  const displayMain = identity
    ? identity.fullNameMasked
    : browserEmail
      ? maskEmail(browserEmail)
      : 'Phiên học viên ẩn danh';

  const displayInitial = displayMain.replace(/[^a-zA-Z0-9À-ỹ]/gu, '').slice(0, 1).toUpperCase() || 'S';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#da2527]">
            Định danh &amp; Bảo mật
          </p>
          <h2 className="mt-1 text-lg font-extrabold text-slate-900">
            Thông tin đã che ẩn an toàn
          </h2>
        </div>
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
          <LockKeyhole size={18} />
        </span>
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-extrabold text-white">
          {displayInitial}
        </span>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-sm font-bold text-slate-900">{displayMain}</strong>
          <small className="block break-words text-xs text-slate-500">
            {identity
              ? `SĐT: ${identity.phoneMasked ?? 'Đã che ẩn'}${identity.emailMasked ? ` · ${identity.emailMasked}` : ''}`
              : 'Dữ liệu cá nhân được cô lập theo phiên HttpOnly và che ẩn PII.'}
          </small>
        </div>
      </div>

      <dl className="mt-4 divide-y divide-slate-100 text-xs">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="flex items-center gap-2 text-slate-600">
            {identity?.phoneVerified ? (
              <ShieldCheck size={15} className="shrink-0 text-emerald-600" />
            ) : (
              <ShieldAlert size={15} className="shrink-0 text-amber-600" />
            )}
            <span>Xác thực OTP số điện thoại</span>
          </dt>
          <dd
            className={`shrink-0 font-bold ${
              identity?.phoneVerified ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {identity?.phoneVerified
              ? 'Đã xác minh'
              : identity
                ? 'Chờ xác thực OTP'
                : 'Chưa mở khóa Lead Gate'}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="flex items-center gap-2 text-slate-600">
            <CheckCircle2
              size={15}
              className={`shrink-0 ${hasVisitor ? 'text-emerald-600' : 'text-slate-400'}`}
            />
            <span>Phiên bảo mật máy chủ</span>
          </dt>
          <dd className="shrink-0 font-bold text-slate-800">
            {hasVisitor ? `Hoạt động từ ${formatDateVi(memberSince)}` : 'Chưa khởi tạo'}
          </dd>
        </div>

        {identity && (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-600">Nhóm đối tượng</dt>
            <dd className="shrink-0 font-semibold text-slate-800">
              {AGE_GROUP_LABELS[identity.ageGroup]}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
