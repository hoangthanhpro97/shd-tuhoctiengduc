'use client';

import {
  Award,
  Check,
  ExternalLink,
  FileCheck2,
  GraduationCap,
  Headphones,
  KeyRound,
  PenLine,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

const benefits = [
  [<Sparkles size={18} key="spark" />, 'Mở khóa toàn bộ lời giải 4 bước', 'Xem đầy đủ phân tích từ khóa, paraphrase và dẫn chứng verbatim cho mọi câu hỏi.'],
  [<PenLine size={18} key="pen" />, 'Kho bài mẫu Schreiben & Sprechen', 'Tham khảo dàn ý, mẫu câu Redemittel chuẩn Goethe & ÖSD để luyện viết và nói có định hướng.'],
  [<Headphones size={18} key="headphones" />, 'Luyện nghe Hören & Diktat', 'Transcript song ngữ, audio phân câu tự động và phản hồi chính tả từng từ tức thì.'],
  [<KeyRound size={18} key="key" />, 'Kích hoạt mở rộng bằng Gift Code', 'Học viên SHD Education nhận mã kích hoạt trực tiếp từ cố vấn để mở rộng kho đề ôn luyện.'],
  [<GraduationCap size={18} key="graduation" />, 'Định hướng lộ trình Du học nghề', 'Cập nhật thông tin lộ trình Ausbildung và chương trình §18b tại cổng SHD Education.'],
  [<FileCheck2 size={18} key="file" />, 'Test đầu vào 1-1 miễn phí', 'Làm bài test đánh giá trình độ hiện tại (A1 – B2) trước khi lựa chọn lớp học phù hợp.'],
];

export default function ProPage() {
  const [submitted, setSubmitted] = useState(false);

  return (
    <main className="pro-page">
      <div className="container">
        <header className="pro-hero">
          <div>
            <p className="eyebrow">
              <Sparkles size={13} /> Học viên SHD · Nền tảng Tự học Phi thương mại
            </p>
            <h1>
              Học đúng phương pháp,
              <br />
              <span>100% miễn phí cho cộng đồng.</span>
            </h1>
            <p>
              Nền tảng Tự học Tiếng Đức SHD không bán gói cước trực tuyến. Toàn bộ người học được sử dụng miễn phí kho tự học cốt lõi; học viên SHD Education có thể nhập Gift Code từ cố vấn để mở rộng tài nguyên bổ trợ.
            </p>
          </div>
          <div className="pro-price-card">
            <span className="badge">Dành cho Học viên &amp; Tự học</span>
            <strong>
              Miễn phí 100% <small>· Không thanh toán</small>
            </strong>
            <p>Kích hoạt mã Gift Code tại trang Tài khoản hoặc khám phá khóa học chính thức</p>
            <div className="flex flex-col gap-2">
              <Link className="button button-primary justify-center" href="/tai-khoan">
                <KeyRound size={14} /> Nhập Code kích hoạt tại Tài khoản
              </Link>
              <a
                className="button justify-center border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                href="https://khoahoc.shdeducation.vn"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} /> Tìm hiểu khóa học tại SHD Education
              </a>
            </div>
          </div>
        </header>

        <section className="pro-comparison-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">So sánh quyền lợi</p>
              <h2>Trải nghiệm Tự học Cộng đồng &amp; Học viên SHD</h2>
            </div>
          </div>
          <div className="pro-comparison-table">
            <div className="pro-comparison-head">
              <span>Quyền lợi</span>
              <strong>Tự học Cộng đồng</strong>
              <strong>Học viên SHD (Code)</strong>
            </div>
            {[
              ['Kho đề mô phỏng ÖSD · Goethe · TELC', 'Đầy đủ đề mở miễn phí', 'Toàn bộ kho đề + bộ ôn mở rộng'],
              ['Giải thích đáp án & dẫn chứng verbatim', 'Có đầy đủ sau khi nộp bài', 'Toàn bộ 4 bước phân tích + ghi chú'],
              ['Theo dõi tiến độ & lịch sử làm bài', 'Lưu trên tài khoản cá nhân', 'Đồng bộ lộ trình A1 – B2 cá nhân hóa'],
              ['Luyện nghe Diktat & Shadowing', 'Miễn phí không giới hạn', 'Đầy đủ kho bài nâng cao theo lớp'],
              ['Đánh giá đầu vào & tư vấn lộ trình', 'Đăng ký lịch test miễn phí', 'Ưu tiên cố vấn học thuật SHD'],
              ['Hình thức kích hoạt quyền mở rộng', 'Không thu phí', 'Gift Code cấp cho học viên SHD'],
            ].map(([feature, free, shdMember]) => (
              <div className="pro-comparison-row" key={feature}>
                <span>{feature}</span>
                <span>{free}</span>
                <span>
                  <Check size={14} /> {shdMember}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="pro-benefits">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Hệ sinh thái SHD Education</p>
              <h2>
                6 giá trị giúp bạn tự học <em>vững chắc hơn</em>
              </h2>
            </div>
          </div>
          <div className="pro-benefit-grid">
            {benefits.map(([icon, title, description]) => (
              <article key={String(title)}>
                <span className="pro-benefit-icon">{icon}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="pro-trust-strip">
          <ShieldCheck size={21} />
          <div>
            <strong>Nền tảng học thuật minh bạch — Bảo mật dữ liệu người học</strong>
            <p>
              Tách biệt hoàn toàn cổng Tự học, cổng Khóa học và cổng Thông tin; không thực hiện giao dịch thương mại hay thu phí tự động trên nền tảng tự học.
            </p>
          </div>
          <Award size={25} />
        </section>

        <section className="pro-consultation" id="consultation">
          <div className="pro-consultation-copy">
            <p className="eyebrow">Đồng hành cùng SHD Education</p>
            <h2>
              Đặt lịch test đầu vào &amp; <span>tư vấn lộ trình.</span>
            </h2>
            <p>
              Để lại thông tin liên hệ để được sắp xếp bài kiểm tra đầu vào 1-1 miễn phí hoặc hỗ trợ kích hoạt Code học viên SHD.
            </p>
            <ul>
              <li>
                <Check size={14} /> Đánh giá đúng cấp độ A1 – B2 hiện tại
              </li>
              <li>
                <Check size={14} /> Tư vấn minh bạch, không thu phí phát sinh
              </li>
              <li>
                <Check size={14} /> Kết nối trực tiếp đội ngũ cố vấn học thuật SHD
              </li>
            </ul>
          </div>
          <form
            className="pro-consultation-form"
            onSubmit={(event) => {
              event.preventDefault();
              setSubmitted(true);
            }}
          >
            <label>
              Họ và tên
              <input required placeholder="Nguyễn Minh Anh" />
            </label>
            <label>
              Số điện thoại
              <input required type="tel" placeholder="09xx xxx xxx" />
            </label>
            <label>
              Nhu cầu hỗ trợ
              <select defaultValue="test">
                <option value="test">Làm test đầu vào 1-1 miễn phí</option>
                <option value="giftcode">Hỗ trợ mã kích hoạt học viên SHD</option>
                <option value="ausbildung">Tìm hiểu lộ trình Du học nghề / §18b</option>
              </select>
            </label>
            <button className="button button-primary" type="submit">
              {submitted ? 'Đã gửi thông tin ✓' : 'Đăng ký tư vấn miễn phí'}
            </button>
            <small>Thông tin của bạn được bảo vệ và chỉ dùng cho tư vấn học thuật tại SHD.</small>
          </form>
        </section>
      </div>
    </main>
  );
}
