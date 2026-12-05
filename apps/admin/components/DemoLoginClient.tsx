'use client';

import { ArrowRight, GraduationCap, Headphones, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { ADMIN_ROLE_DEFINITIONS, type AdminRole } from '../lib/roles';

const ROLE_ICONS: Record<AdminRole, typeof ShieldCheck> = {
  super_admin: ShieldCheck,
  teacher: GraduationCap,
  consultant: Headphones,
};

export function DemoLoginClient({
  allowDemoLogin,
  runtimeStage = allowDemoLogin ? 'demo' : 'production',
  isDemoMode = allowDemoLogin,
  demoConfigWarning = null,
}: {
  allowDemoLogin: boolean;
  runtimeStage?: 'development' | 'test' | 'demo' | 'production';
  isDemoMode?: boolean;
  demoConfigWarning?: string | null;
}) {
  const [busyRole, setBusyRole] = useState<AdminRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loginAs(role: AdminRole) {
    setBusyRole(role);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const payload = (await res.json()) as { ok?: boolean; detail?: string };
      if (!res.ok) {
        setError(payload.detail ?? 'Không thể đăng nhập Demo.');
        setBusyRole(null);
        return;
      }
      window.location.href = '/';
    } catch {
      setError('Lỗi kết nối tới server xác thực.');
      setBusyRole(null);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo-shd-tu-hoc-tieng-duc.png"
              alt="SHD Education"
              className="h-10 w-auto object-contain"
            />
          </div>
          <span className="inline-flex items-center rounded-full bg-rose-50 px-3 py-1 text-xs font-extrabold text-[#da2527]">
            SHD Admin Portal · {isDemoMode ? `Demo (${runtimeStage})` : 'Production'}
          </span>
        </div>

        {demoConfigWarning && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900"
          >
            {demoConfigWarning}
          </div>
        )}

        <div className="mt-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Cổng Quản Trị <span className="text-[#da2527]">SHD Tự học tiếng Đức</span>
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Phân hệ vận hành KPI tuyển sinh, Lead CRM, Audit Log bảo mật PII và Cấu hình Banner động. Không lập chỉ mục tìm kiếm (<code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">noindex, nofollow</code>).
          </p>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-[#da2527]">
            {error}
          </div>
        )}

        {allowDemoLogin ? (
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(['super_admin', 'teacher', 'consultant'] as const).map((roleKey) => {
              const info = ADMIN_ROLE_DEFINITIONS[roleKey];
              const Icon = ROLE_ICONS[roleKey];
              const isBusy = busyRole === roleKey;

              return (
                <div
                  key={roleKey}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-5 transition-all hover:border-rose-200 hover:bg-white hover:shadow-sm"
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-[#da2527]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-base font-extrabold text-slate-900">{info.label}</h2>
                    <p className="mt-0.5 text-[11px] font-bold text-slate-400">{info.role}</p>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                      {info.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyRole !== null}
                    onClick={() => void loginAs(roleKey)}
                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#da2527] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#b81e20] disabled:opacity-50"
                  >
                    <span>{isBusy ? 'Đang vào cổng...' : 'Đăng nhập Demo 1 chạm'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            Chế độ đăng nhập Demo 1 chạm đang tắt (<code className="font-mono text-xs">ALLOW_ADMIN_DEMO_LOGIN=false</code>). Vui lòng cấu hình SSO nội bộ hoặc bật <code className="font-mono text-xs">ALLOW_ADMIN_DEMO_LOGIN=true</code> cho môi trường demo.
          </div>
        )}
      </div>
    </main>
  );
}
