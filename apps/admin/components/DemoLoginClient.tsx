'use client';

import { ArrowRight, GraduationCap, Headphones, KeyRound, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submittingStaff, setSubmittingStaff] = useState(false);
  const [busyRole, setBusyRole] = useState<AdminRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  const demoAllowedHere = allowDemoLogin && isDemoMode && runtimeStage !== 'production';

  async function handleStaffLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingStaff || busyRole) return;
    setSubmittingStaff(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; detail?: string };
      if (!res.ok) {
        setError(payload.detail ?? 'Không thể đăng nhập bằng tài khoản nhân sự.');
        setSubmittingStaff(false);
        return;
      }
      window.location.href = '/';
    } catch {
      setError('Lỗi kết nối tới server xác thực.');
      setSubmittingStaff(false);
    }
  }

  async function loginAs(role: AdminRole) {
    if (!demoAllowedHere) return;
    setBusyRole(role);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; detail?: string };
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
            Đăng nhập bằng tài khoản nhân sự chính thức (<code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">staff_users</code>). Không lập chỉ mục tìm kiếm (<code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">noindex, nofollow</code>).
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-[#da2527]"
          >
            {error}
          </div>
        )}

        {/* Real Staff Account Login Form */}
        <form
          onSubmit={(e) => void handleStaffLogin(e)}
          className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <KeyRound className="h-4 w-4 text-[#da2527]" />
            <span>Đăng nhập Tài khoản Nhân sự</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-bold text-slate-700">
              Email nhân sự
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@shd.edu.vn"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Mật khẩu
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Hỗ trợ đủ 5 vai trò chuẩn: <code className="font-mono">admin</code>,{' '}
              <code className="font-mono">teacher</code>, <code className="font-mono">advisor</code>,{' '}
              <code className="font-mono">dpo</code>, <code className="font-mono">auditor</code>.
            </p>
            <button
              type="submit"
              disabled={submittingStaff || busyRole !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#b81e20] disabled:opacity-50"
            >
              <span>{submittingStaff ? 'Đang xác thực...' : 'Đăng nhập Nhân sự'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>

        {demoAllowedHere ? (
          <div className="mt-7 border-t border-slate-100 pt-6">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Hoặc truy cập nhanh chế độ Demo cô lập ({runtimeStage})
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(['super_admin', 'teacher', 'consultant'] as const).map((roleKey) => {
                const info = ADMIN_ROLE_DEFINITIONS[roleKey];
                const Icon = ROLE_ICONS[roleKey];
                const isBusy = busyRole === roleKey;

                return (
                  <div
                    key={roleKey}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition-all hover:border-rose-200 hover:bg-white hover:shadow-sm"
                  >
                    <div>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#da2527]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <h2 className="mt-3 text-sm font-extrabold text-slate-900">{info.label}</h2>
                      <p className="mt-0.5 text-[11px] font-bold text-slate-400">
                        {info.canonicalRole} ({info.role})
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busyRole !== null || submittingStaff}
                      onClick={() => void loginAs(roleKey)}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-[#da2527] hover:text-[#da2527] disabled:opacity-50"
                    >
                      <span>{isBusy ? 'Đang vào cổng...' : 'Demo 1 chạm'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            Chế độ đăng nhập Demo 1 chạm đang tắt (<code className="font-mono">ALLOW_ADMIN_DEMO_LOGIN=false</code>). Chỉ tài khoản nhân sự hợp lệ trong <code className="font-mono">staff_users</code> mới được phép truy cập.
          </div>
        )}
      </div>
    </main>
  );
}
