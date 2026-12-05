import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('apps/web')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

/**
 * Cryptographic Freeze Baseline for student Exam Room UI components (FND-07).
 * Line endings are normalized to LF so Windows/Linux CI verify identical bytes.
 */
const FROZEN_EXAM_COMPONENTS: ReadonlyArray<{ path: string; sha256: string }> = [
  {
    path: 'apps/web/components/exam-room/ExamWorkspace.tsx',
    sha256: '0c42109eff3088b70319f836b0e7570ca9ac4a1c47d899c6caf31228d8cb0ec2',
  },
  {
    path: 'apps/web/components/exam-room/ReadingPassagePane.tsx',
    sha256: '823d31f8ddcdfec5e42e3cbabd7845c5a8a7ec2c11f31da8f427a1042f51eb3d',
  },
  {
    path: 'apps/web/components/exam-room/core/ListeningAudioPane.tsx',
    sha256: 'de7215cc83e2b8bf4f3eb1118e1812daaaf825c699d55acaa434eff8493e79ba',
  },
  {
    path: 'apps/web/components/diktat/DiktatWorkspace.tsx',
    sha256: '59994b961a2cead9fbe86c07bd765e10f91e36fd17906805090395f034654e44',
  },
  {
    path: 'apps/web/components/exam-room/questions/QuestionRenderer.tsx',
    sha256: 'c90ec73165eda9b34525ee0e2ff3062c0a837cfc9fb9a8f23e58e6d01ffd8ec6',
  },
  {
    path: 'apps/web/components/exam-room/core/QuestionRenderer.tsx',
    sha256: '2b1e1f8d4656a403c308327313c710a101cf54ff7ac9c352c811a58faa332bfe',
  },
  {
    path: 'apps/web/components/exam-room/ExamBottomPagination.tsx',
    sha256: '32a5db5f2a6f073df18b8fa0d792897223cda8cc29f61bc818c2e4a44773483f',
  },
];

function collectCodeFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCodeFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

describe('Student Exam Room UI Freeze & Public Boundary Guard (FND-06 / FND-07)', () => {
  it.each(FROZEN_EXAM_COMPONENTS)(
    'preserves frozen component checksum unchanged: $path',
    ({ path: relPath, sha256 }) => {
      const fullPath = resolve(repoRoot, relPath);
      expect(existsSync(fullPath)).toBe(true);
      const normalized = readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
      const actualHash = createHash('sha256').update(normalized).digest('hex');
      expect(actualHash).toBe(sha256);
    },
  );

  it('keeps apps/web completely decoupled from @shd/admin and apps/admin', () => {
    const webSourceFiles = [
      ...collectCodeFiles(resolve(repoRoot, 'apps/web/app')),
      ...collectCodeFiles(resolve(repoRoot, 'apps/web/components')),
      ...collectCodeFiles(resolve(repoRoot, 'apps/web/lib')),
    ].filter((file) => /\.(ts|tsx|js|jsx|mjs)$/u.test(file));

    expect(webSourceFiles.length).toBeGreaterThan(10);
    for (const file of webSourceFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/@shd\/admin|apps\/admin/u);
    }
  });

  it('never places exam JSON fixtures or serverGradingKeys in apps/web/public or client bundles', () => {
    const publicFiles = collectCodeFiles(resolve(repoRoot, 'apps/web/public'));
    for (const file of publicFiles) {
      expect(file).not.toMatch(/\.json$/iu);
      if (/\.(txt|html|js|mjs|css|svg)$/iu.test(file)) {
        const content = readFileSync(file, 'utf8');
        expect(content).not.toContain('serverGradingKeys');
      }
    }

    const staticChunksDir = resolve(repoRoot, 'apps/web/.next/static/chunks');
    const chunkFiles = collectCodeFiles(staticChunksDir).filter((file) => file.endsWith('.js'));
    for (const chunkFile of chunkFiles) {
      const content = readFileSync(chunkFile, 'utf8');
      expect(content).not.toMatch(/["']?serverGradingKeys["']?\s*:\s*\[/u);
      expect(content).not.toMatch(/trapExplanationVi["']?\s*:\s*["'][^"']{8,}/u);
    }
  });
});
