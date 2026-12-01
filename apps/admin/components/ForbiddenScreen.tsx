'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { ADMIN_ROLE_DEFINITIONS, type AdminUser } from '../lib/roles';

export function ForbiddenScreen({
  user,
  sectionLabel,
}: {
  user: AdminUser;
  sectionLabel: string;
}) {
  const roleInfo = ADMIN_ROLE_DEFINITIONS[user.role];

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-[#da2527]">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <p className="mt-4 text-xs font-bold uppercase tracking-widest text-[#da2527]">
        HTTP 403 · Từ chối truy cập
      </p>
      <h1 className="mt-2 text-2xl font-extrabold text-slate-900">
        Không có quyền mở mục {sectionLabel}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        Tài khoản hiện tại (<strong>{user.email}</strong>) đang mang vai trò{' '}
        <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
          {roleInfo.label} ({user.role})
        </span>
        . {roleInfo.description}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center rounded-xl bg-[#da2527] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#b81e20]"
        >
          Quay về Dashboard KPI
        </Link>
      </div>
    </div>
  );
}
