'use client';

import { useState } from 'react';
import type { AttemptReviewPayload } from '@shd/contracts';
import { getClientAttributionSnapshot } from '../../lib/attribution-client';

export function LeadGateModal({
  attemptId,
  onClose,
  onUnlocked,
}: {
  attemptId: string;
  onClose: () => void;
  onUnlocked: (payload: { review: AttemptReviewPayload }) => void;
}) {
  const currentYear = new Date().getFullYear();
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    phoneNumber: '',
    birthYear: String(currentYear - 20),
    ageGroup: 'university',
    learningTarget: 'B1',
    parentPhoneNumber: '',
    expectedGraduationYear: '',
    hasRelativesInGermany: 'unknown',
    // SEC-04: Tuyệt đối không tích sẵn checkbox đồng ý (no pre-check) theo Luật 91/2025/QH15
    consentShdEducation: false,
    consentShdCareer: false,
  });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsedBirthYear = Number(form.birthYear);
  const isUnder18ByBirthYear =
    Number.isInteger(parsedBirthYear) && parsedBirthYear >= 1900 && currentYear - parsedBirthYear < 18;
  const requiresGuardianPhone = isUnder18ByBirthYear || form.ageGroup === 'student_under18';

  function handleBirthYearChange(nextValue: string) {
    const yearNum = Number(nextValue);
    const nextUnder18 = Number.isInteger(yearNum) && yearNum >= 1900 && currentYear - yearNum < 18;
    setForm((prev) => ({
      ...prev,
      birthYear: nextValue,
      ageGroup: nextUnder18 ? 'student_under18' : prev.ageGroup === 'student_under18' ? 'university' : prev.ageGroup,
      consentShdCareer: nextUnder18 ? false : prev.consentShdCareer,
    }));
  }

  async function submitDetails(event: React.FormEvent) {
    event.preventDefault();
    if (!form.consentShdEducation) {
      setError('Vui lòng đánh dấu đồng ý xử lý dữ liệu học tập trước khi nhận OTP.');
      return;
    }
    setBusy(true);
    setError(null);
    const trimmedParentPhone = form.parentPhoneNumber.trim();
    const gradYearNum = Number(form.expectedGraduationYear.trim());
    const hasExpectedGradYear =
      form.expectedGraduationYear.trim().length === 4 &&
      Number.isInteger(gradYearNum) &&
      gradYearNum >= 1980 &&
      gradYearNum <= 2100;
    const requestBody = {
      fullName: form.fullName,
      phoneNumber: form.phoneNumber,
      birthYear: Number(form.birthYear),
      ageGroup: form.ageGroup,
      learningTarget: form.learningTarget,
      consentShdEducation: form.consentShdEducation,
      consentShdCareer: requiresGuardianPhone ? false : form.consentShdCareer,
      attribution: getClientAttributionSnapshot(),
      ...(requiresGuardianPhone && trimmedParentPhone ? { parentPhoneNumber: trimmedParentPhone } : {}),
      ...(hasExpectedGradYear ? { expectedGraduationYear: gradYearNum } : {}),
      ...(form.hasRelativesInGermany === 'yes'
        ? { hasRelativesInGermany: true }
        : form.hasRelativesInGermany === 'no'
          ? { hasRelativesInGermany: false }
          : {}),
    };
    const response = await fetch(`/api/v1/attempts/${attemptId}/lead-gate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) {
      setError(payload.detail ?? 'Không thể gửi thông tin.');
      return;
    }
    setChallengeId(payload.challengeId);
    setStep('otp');
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!challengeId) return;
    setBusy(true);
    setError(null);
    const verifyResponse = await fetch(`/api/v1/attempts/${attemptId}/otp/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        challengeId,
        code,
        consentShdEducation: form.consentShdEducation,
        consentShdCareer: requiresGuardianPhone ? false : form.consentShdCareer,
      }),
    });
    if (!verifyResponse.ok) {
      const payload = await verifyResponse.json();
      setError(payload.detail ?? 'OTP chưa đúng.');
      setBusy(false);
      return;
    }
    const unlockResponse = await fetch(`/api/v1/attempts/${attemptId}/unlock`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ challengeId }),
    });
    const unlocked = await unlockResponse.json();
    setBusy(false);
    if (!unlockResponse.ok) {
      setError(unlocked.detail ?? 'Chưa mở khóa được.');
      return;
    }
    onUnlocked({ review: unlocked.review });
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="lead-modal" role="dialog" aria-modal="true" aria-labelledby="lead-title">
        <button className="modal-close" type="button" onClick={onClose} aria-label="Đóng">
          ×
        </button>
        <p className="eyebrow">Mở lời giải chi tiết</p>
        <h2 id="lead-title">Học đúng từ lỗi sai của bạn</h2>
        {step === 'details' ? (
          <form onSubmit={submitDetails} className="lead-form">
            <label>
              Họ và tên
              <input
                required
                value={form.fullName}
                onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              />
            </label>
            <label>
              Số điện thoại Việt Nam
              <input
                required
                inputMode="tel"
                pattern="(03|05|07|08|09)[0-9]{8}"
                value={form.phoneNumber}
                onChange={(event) => setForm({ ...form, phoneNumber: event.target.value })}
              />
            </label>
            <div className="form-row">
              <label>
                Năm sinh
                <input
                  required
                  type="number"
                  min={1900}
                  max={currentYear}
                  value={form.birthYear}
                  onChange={(event) => handleBirthYearChange(event.target.value)}
                />
              </label>
              <label>
                Nhóm tuổi
                <select
                  value={form.ageGroup}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      ageGroup: event.target.value,
                      consentShdCareer: event.target.value === 'student_under18' ? false : form.consentShdCareer,
                    })
                  }
                >
                  <option value="student_under18">Dưới 18 tuổi</option>
                  <option value="university" disabled={isUnder18ByBirthYear}>
                    Sinh viên
                  </option>
                  <option value="worker" disabled={isUnder18ByBirthYear}>
                    Đang đi làm
                  </option>
                  <option value="parent" disabled={isUnder18ByBirthYear}>
                    Phụ huynh
                  </option>
                </select>
              </label>
            </div>
            {requiresGuardianPhone && (
              <label>
                Số điện thoại phụ huynh (bắt buộc cho học viên dưới 18 tuổi)
                <input
                  required
                  inputMode="tel"
                  pattern="(03|05|07|08|09)[0-9]{8}"
                  value={form.parentPhoneNumber}
                  onChange={(event) => setForm({ ...form, parentPhoneNumber: event.target.value })}
                />
              </label>
            )}
            <label>
              Mục tiêu học tập
              <input
                required
                value={form.learningTarget}
                onChange={(event) => setForm({ ...form, learningTarget: event.target.value })}
              />
            </label>
            <div className="form-row">
              <label>
                Năm dự kiến tốt nghiệp (tùy chọn)
                <input
                  type="number"
                  min={1980}
                  max={2100}
                  placeholder="VD: 2027"
                  value={form.expectedGraduationYear}
                  onChange={(event) =>
                    setForm({ ...form, expectedGraduationYear: event.target.value })
                  }
                />
              </label>
              <label>
                Người thân tại Đức (tùy chọn)
                <select
                  value={form.hasRelativesInGermany}
                  onChange={(event) =>
                    setForm({ ...form, hasRelativesInGermany: event.target.value })
                  }
                >
                  <option value="unknown">Chưa khai báo</option>
                  <option value="yes">Có người thân tại Đức</option>
                  <option value="no">Không có</option>
                </select>
              </label>
            </div>
            <label className="consent-line">
              <input
                type="checkbox"
                checked={form.consentShdEducation}
                required
                onChange={(event) => setForm({ ...form, consentShdEducation: event.target.checked })}
              />
              Tôi đồng ý để SHD Education xử lý dữ liệu cần thiết cho việc học tập và mở khóa lời giải.
            </label>
            <label className="consent-line">
              <input
                type="checkbox"
                checked={requiresGuardianPhone ? false : form.consentShdCareer}
                disabled={requiresGuardianPhone}
                onChange={(event) => setForm({ ...form, consentShdCareer: event.target.checked })}
              />
              {requiresGuardianPhone
                ? 'Nhận tư vấn lộ trình sẽ mở sau khi phụ huynh hoàn tất xác minh.'
                : 'Tôi muốn nhận tư vấn lộ trình học tập & nghề nghiệp (không bắt buộc).'}
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary" disabled={busy} type="submit">
              {busy ? 'Đang gửi...' : 'Nhận mã OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="lead-form">
            <p>Mã xác thực đã được gửi tới số điện thoại của bạn.</p>
            <label>
              Nhập mã OTP
              <input
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary" disabled={busy} type="submit">
              {busy ? 'Đang xác thực...' : 'Xác thực và mở khóa'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
