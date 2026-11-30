import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = process.env.SCREENSHOT_BASE_URL ?? 'http://127.0.0.1:3033';
const outDir = path.join(root, 'screenshots', 'desktop');

await fs.mkdir(outDir, { recursive: true });

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

function parseMatrixTxTy(transformStr) {
  if (!transformStr || transformStr === 'none') return { tx: 0, ty: 0, raw: transformStr };
  const match2d = transformStr.match(/^matrix\(([^)]+)\)$/);
  if (match2d) {
    const parts = match2d[1].split(',').map((s) => Number.parseFloat(s.trim()));
    return { tx: parts[4] ?? 0, ty: parts[5] ?? 0, raw: transformStr };
  }
  const match3d = transformStr.match(/^matrix3d\(([^)]+)\)$/);
  if (match3d) {
    const parts = match3d[1].split(',').map((s) => Number.parseFloat(s.trim()));
    return { tx: parts[12] ?? 0, ty: parts[13] ?? 0, raw: transformStr };
  }
  return { tx: 0, ty: 0, raw: transformStr };
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    recordVideo: { dir: outDir, size: { width: 1440, height: 900 } },
  });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/api/v1/attempts')) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  const res = await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 35000 });
  if (!res || !res.ok()) throw new Error(`GET / returned ${res?.status() ?? 'no response'}`);
  await page.evaluate(() => document.fonts?.ready);

  // Foreground stability baseline + Hero Alignment
  const fgBefore = await page.evaluate(() => {
    const hero = document.querySelector('[data-testid="hero-section"]');
    const h1 = hero?.querySelector('h1');
    const p = hero?.querySelector('p');
    const cta = hero?.querySelector('button');
    const heroRect = hero?.getBoundingClientRect();
    const h1Rect = h1?.getBoundingClientRect();
    const pRect = p?.getBoundingClientRect();
    const ctaRect = cta?.getBoundingClientRect();
    return {
      heroCenterX: heroRect ? heroRect.left + heroRect.width / 2 : 0,
      h1: h1Rect ? { left: h1Rect.left, top: h1Rect.top, centerX: h1Rect.left + h1Rect.width / 2 } : null,
      p: pRect ? { left: pRect.left, top: pRect.top, centerX: pRect.left + pRect.width / 2 } : null,
      cta: ctaRect ? { left: ctaRect.left, top: ctaRect.top, centerX: ctaRect.left + ctaRect.width / 2 } : null,
    };
  });

  if (
    !fgBefore.h1 ||
    !fgBefore.p ||
    !fgBefore.cta ||
    Math.abs(fgBefore.h1.centerX - fgBefore.heroCenterX) > 3 ||
    Math.abs(fgBefore.p.centerX - fgBefore.heroCenterX) > 3 ||
    Math.abs(fgBefore.cta.centerX - fgBefore.heroCenterX) > 3
  ) {
    throw new Error(`Hero Alignment failed: ${JSON.stringify(fgBefore)}`);
  }

  // TEST A – Autonomous Motion (stationary pointer, measure T=0s, T=2s, T=5s, T=10s)
  const readBookSamples = async () =>
    page.evaluate(() => {
      const drifters = Array.from(document.querySelectorAll('[data-testid="floating-books-bg"] .shd-fb-drift'));
      return drifters.slice(0, 4).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-drift-book'),
          transform: getComputedStyle(el).transform,
          rect: { x: Number(r.left.toFixed(2)), y: Number(r.top.toFixed(2)) },
        };
      });
    });

  const t0 = await readBookSamples();
  await page.waitForTimeout(2000);
  const t2 = await readBookSamples();
  await page.waitForTimeout(3000);
  const t5 = await readBookSamples();
  await page.waitForTimeout(5000);
  const t10 = await readBookSamples();

  const autonomousChanged = t0.every(
    (s, idx) =>
      s.transform !== t2[idx].transform &&
      t2[idx].transform !== t5[idx].transform &&
      t5[idx].transform !== t10[idx].transform &&
      (Math.abs(t2[idx].rect.y - s.rect.y) > 0.5 || Math.abs(t5[idx].rect.y - t2[idx].rect.y) > 0.5),
  );
  if (!autonomousChanged) {
    throw new Error(`Autonomous Motion failed at T=0/2/5/10s: ${JSON.stringify({ t0, t2, t5, t10 })}`);
  }

  // TEST B – Interactive Mouse Parallax (1 : 0.5 : 0.25)
  const heroBox = await page.locator('[data-testid="hero-section"]').boundingBox();
  if (!heroBox) throw new Error('Hero boundingBox missing');
  await page.mouse.move(heroBox.x + heroBox.width * 0.5, heroBox.y + heroBox.height * 0.5);
  await page.waitForTimeout(120);
  await page.mouse.move(heroBox.x + heroBox.width * 0.92, heroBox.y + heroBox.height * 0.78, { steps: 14 });
  await page.waitForTimeout(550);

  const planesMovedRaw = await page.evaluate(() =>
    [0, 1, 2].map((i) => {
      const el = document.querySelector(`[data-testid="floating-books-bg"] [data-plane="${i}"]`);
      return el ? getComputedStyle(el).transform : 'none';
    }),
  );
  const pMoved = planesMovedRaw.map(parseMatrixTxTy);
  const ratioMidX = Math.abs(pMoved[0].tx) > 1 ? pMoved[1].tx / pMoved[0].tx : 0;
  const ratioFarX = Math.abs(pMoved[0].tx) > 1 ? pMoved[2].tx / pMoved[0].tx : 0;

  if (
    Math.abs(pMoved[0].tx) < 20 ||
    Math.abs(ratioMidX - 0.5) > 0.04 ||
    Math.abs(ratioFarX - 0.25) > 0.04
  ) {
    throw new Error(`Mouse Parallax 1:0.5:0.25 failed: ${JSON.stringify({ pMoved, ratioMidX, ratioFarX })}`);
  }

  // Verify Foreground Stability after parallax & drift
  const fgAfter = await page.evaluate(() => {
    const hero = document.querySelector('[data-testid="hero-section"]');
    const h1 = hero?.querySelector('h1')?.getBoundingClientRect();
    return h1 ? { left: h1.left, top: h1.top } : null;
  });
  if (Math.abs((fgAfter?.left ?? 0) - fgBefore.h1.left) > 0.5 || Math.abs((fgAfter?.top ?? 0) - fgBefore.h1.top) > 0.5) {
    throw new Error(`Foreground moved during parallax: ${JSON.stringify({ fgBefore, fgAfter })}`);
  }

  // TEST Pointer Leave smooth return
  await page.evaluate(() => {
    document.querySelector('[data-testid="hero-section"]')?.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }));
  });
  await page.waitForTimeout(750);
  const planesAfterLeave = await page.evaluate(() =>
    [0, 1, 2].map((i) => getComputedStyle(document.querySelector(`[data-testid="floating-books-bg"] [data-plane="${i}"]`)).transform),
  );
  const pLeft = planesAfterLeave.map(parseMatrixTxTy);
  if (Math.abs(pLeft[0].tx) > 3 || Math.abs(pLeft[0].ty) > 3) {
    throw new Error(`Pointer leave did not return planes to 0: ${JSON.stringify(pLeft)}`);
  }

  // TEST C – Scroll-Driven Background Motion (GSAP ScrollTrigger)
  const scrollLayerTop = await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-layer="features"]');
    return el ? getComputedStyle(el).transform : 'none';
  });
  await page.evaluate(() => window.scrollTo({ top: 920, behavior: 'smooth' }));
  await page.waitForTimeout(850);
  const scrollLayerMid = await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-layer="features"]');
    return el ? getComputedStyle(el).transform : 'none';
  });
  await page.evaluate(() => window.scrollTo({ top: 1850, behavior: 'smooth' }));
  await page.waitForTimeout(850);
  const scrollLayerLib = await page.evaluate(() => {
    const el = document.querySelector('[data-scroll-layer="library"]');
    return el ? getComputedStyle(el).transform : 'none';
  });
  const sTop = parseMatrixTxTy(scrollLayerTop);
  const sMid = parseMatrixTxTy(scrollLayerMid);
  if (Math.abs(sMid.ty - sTop.ty) < 5) {
    throw new Error(`ScrollTrigger parallax did not move features scroll layer: ${JSON.stringify({ sTop, sMid, scrollLayerLib })}`);
  }

  // Close video context cleanly and rename recorded video file
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'home-redesign-hero.png'), fullPage: false, animations: 'allow' });
  await page.evaluate(() => window.scrollTo({ top: 260, behavior: 'instant' }));
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, 'home-redesign-transition.png'), fullPage: false, animations: 'allow' });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const video = page.video();
  await context.close();
  if (video) {
    const recordedPath = await video.path();
    const targetVideoPath = path.join(outDir, 'homepage-motion.webm');
    await fs.rm(targetVideoPath, { force: true });
    await fs.rename(recordedPath, targetVideoPath);
  }

  // Quick verification page for Reduced Motion, Pause Toggle, UI checks, and Mobile
  const checkPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  checkPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  checkPage.on('pageerror', (err) => pageErrors.push(err.message));

  await checkPage.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 35000 });
  await checkPage.evaluate(() => document.fonts?.ready);
  await checkPage.waitForTimeout(300);

  // Pause & Resume control test
  await checkPage.getByTestId('floating-books-motion-toggle').click();
  await checkPage.waitForTimeout(150);
  const pausedT0 = await checkPage.evaluate(() => {
    const bg = document.querySelector('[data-testid="floating-books-bg"]');
    const el = bg?.querySelector('.shd-fb-drift');
    return { running: bg?.getAttribute('data-running'), transform: el ? getComputedStyle(el).transform : null };
  });
  await checkPage.waitForTimeout(500);
  const pausedT1 = await checkPage.evaluate(() => {
    const el = document.querySelector('[data-testid="floating-books-bg"] .shd-fb-drift');
    return el ? getComputedStyle(el).transform : null;
  });
  if (pausedT0.running !== 'false' || pausedT0.transform !== pausedT1) {
    throw new Error(`Pause control failed to freeze GSAP tweens: ${JSON.stringify({ pausedT0, pausedT1 })}`);
  }
  await checkPage.getByTestId('floating-books-motion-toggle').click();
  await checkPage.waitForTimeout(200);

  // Reduced motion test
  await checkPage.emulateMedia({ reducedMotion: 'reduce' });
  await checkPage.waitForTimeout(200);
  const reducedState = await checkPage.evaluate(() => {
    const toggle = document.querySelector('[data-testid="floating-books-motion-toggle"]');
    return {
      running: document.querySelector('[data-testid="floating-books-bg"]')?.getAttribute('data-running'),
      toggleHidden: !toggle || getComputedStyle(toggle).display === 'none',
    };
  });
  if (reducedState.running !== 'false' || !reducedState.toggleHidden) {
    throw new Error(`Reduced motion check failed: ${JSON.stringify(reducedState)}`);
  }
  await checkPage.emulateMedia({ reducedMotion: 'no-preference' });

  // UI & Layout checks
  const uiCheck = await checkPage.evaluate(() => {
    const text = document.body.innerText;
    const forbidden = [
      'Bài test mới nhất',
      'Cập nhật mới nhất',
      'Xem kho 37 đề thi',
      'SHD Education · Tự học Tiếng Đức A1–B2',
      'Phương pháp SHD',
    ];
    return {
      forbiddenFound: forbidden.filter((f) => text.toLowerCase().includes(f.toLowerCase())),
      overflowDesktop: document.body.scrollWidth > window.innerWidth,
    };
  });
  if (uiCheck.forbiddenFound.length > 0 || uiCheck.overflowDesktop) {
    throw new Error(`UI/Layout check failed: ${JSON.stringify(uiCheck)}`);
  }

  await checkPage.getByRole('button', { name: 'Đã hiểu' }).click();
  await checkPage.waitForTimeout(150);
  const fullHeight = await checkPage.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y <= fullHeight; y += 500) {
    await checkPage.evaluate((pos) => window.scrollTo({ top: pos, behavior: 'instant' }), y);
    await checkPage.waitForTimeout(120);
  }
  await checkPage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await checkPage.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    imgs.forEach((img) => { if (img.loading === 'lazy') img.loading = 'eager'; });
    await Promise.all(imgs.map((img) => img.complete || new Promise((r) => { const t = setTimeout(r, 8000); img.addEventListener('load', () => { clearTimeout(t); r(); }, { once: true }); })));
  });
  await checkPage.screenshot({ path: path.join(outDir, 'home-redesign-full.png'), fullPage: true, animations: 'disabled' });

  // Mobile 375x812 check
  const mobile = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
  await mobile.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 35000 });
  await mobile.waitForTimeout(400);
  const mobileCheck = await mobile.evaluate(() => ({
    bodyWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
  }));
  if (mobileCheck.bodyWidth > mobileCheck.viewportWidth) {
    throw new Error(`Mobile overflow: ${JSON.stringify(mobileCheck)}`);
  }
  await mobile.screenshot({ path: path.join(outDir, 'home-redesign-mobile.png'), fullPage: false, animations: 'allow' });

  if (consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
    throw new Error(`Runtime errors: ${JSON.stringify({ consoleErrors, pageErrors, failedRequests })}`);
  }

  console.log(JSON.stringify({
    autonomousMotion: {
      book0_id: t0[0].id,
      T0: t0[0].transform,
      T2: t2[0].transform,
      T5: t5[0].transform,
      T10: t10[0].transform,
      T0_rect: t0[0].rect,
      T2_rect: t2[0].rect,
      T5_rect: t5[0].rect,
      T10_rect: t10[0].rect,
    },
    mouseParallax: {
      plane0: pMoved[0],
      plane1: pMoved[1],
      plane2: pMoved[2],
      ratioMidX: Number(ratioMidX.toFixed(4)),
      ratioFarX: Number(ratioFarX.toFixed(4)),
    },
    pointerLeave: pLeft,
    scrollParallax: { sTop, sMid, scrollLayerLib },
    foregroundStability: { fgBefore: fgBefore.h1, fgAfter },
    pausedState: pausedT0,
    reducedState,
    mobileCheck,
    videoRecorded: 'screenshots/desktop/homepage-motion.webm',
    consoleErrors,
    pageErrors,
  }, null, 2));
} finally {
  await browser.close();
}
