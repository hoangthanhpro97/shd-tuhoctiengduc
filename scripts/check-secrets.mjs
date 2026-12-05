import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SECRET_PATTERNS = [
  { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'AWS Access Key', regex: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/ },
  { name: 'Generic Secret Token', regex: /(?:bearer|token|apikey|api_key|password)\s*[:=]\s*['"][a-zA-Z0-9_\-]{24,}['"]/i },
  { name: 'Zalo / Social App Secret', regex: /app_secret\s*[:=]\s*['"][a-zA-Z0-9]{16,}['"]/i },
];

const REMOTE_DB_URI_PATTERN =
  /postgres(?:ql)?:\/\/[^:\s'"`<>]+:([^@\s'"`<>]+)@(?!127\.0\.0\.1\b|localhost\b|host(?:[:/]|$)|ep-demo(?:\.|\b))[^\s'"`<>]+/i;

const TRACKED_ENV_PATTERN = /(?:^|\/)\.env(?:\.[^/]+)?$/;

const IGNORE_FILES = [
  '.env.example',
  'scripts/check-secrets.mjs',
  'docs/engineering-rules.md',
];

const PUBLIC_ASSET_FORBIDDEN_KEY_PATTERN = /"(?:serverGradingKeys|correctOption|trapExplanationVi)"/;
const CLIENT_FORBIDDEN_IMPORT_PATTERN =
  /(?:content\/exams|exam-answer-key-loader|createServerExamKeyPayload|serverGradingKeys)/;

function toPosix(relPath) {
  return relPath.replace(/\\/g, '/');
}

function isBinaryOrMediaPath(relPath) {
  return /\.(?:png|jpe?g|webp|gif|ico|mp3|wav|woff2?|ttf|pdf|zip)$/i.test(relPath);
}

function isDocumentationOrTestFixture(relPath) {
  const posix = toPosix(relPath);
  return (
    posix.startsWith('docs/') ||
    posix.endsWith('.md') ||
    posix.includes('/tests/') ||
    posix.endsWith('.test.ts') ||
    posix.endsWith('.test.tsx') ||
    posix.endsWith('.spec.ts')
  );
}

export function scanContentForSecrets(relPath, content) {
  const posix = toPosix(relPath);
  if (IGNORE_FILES.some((ign) => posix === ign || posix.endsWith(`/${ign}`))) {
    return [];
  }
  if (isBinaryOrMediaPath(posix)) {
    return [];
  }

  const hits = [];

  if (TRACKED_ENV_PATTERN.test(posix) && !posix.endsWith('.env.example')) {
    hits.push({ file: posix, pattern: 'Tracked Env File' });
  }

  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(content)) {
      hits.push({ file: posix, pattern: pattern.name });
    }
  }

  if (!isDocumentationOrTestFixture(posix)) {
    const dbMatch = REMOTE_DB_URI_PATTERN.exec(content);
    if (dbMatch && !/dummy|placeholder|example|test_password/i.test(dbMatch[1] ?? '')) {
      hits.push({ file: posix, pattern: 'Remote Database Credential URI' });
    }
  }

  return hits;
}

export function scanPublicAssetForAnswerKeys(relPath, content) {
  const posix = toPosix(relPath);
  if (isBinaryOrMediaPath(posix)) return [];
  if (PUBLIC_ASSET_FORBIDDEN_KEY_PATTERN.test(content) || /\bserverGradingKeys\b/.test(content)) {
    return [{ file: posix, pattern: 'Public Answer Key Leakage' }];
  }
  return [];
}

export function scanClientModuleForAnswerKeyImports(relPath, content) {
  const posix = toPosix(relPath);
  if (!/\.(?:ts|tsx|js|jsx|mjs)$/i.test(posix)) return [];
  const trimmed = content.trimStart();
  const isClientModule = trimmed.startsWith("'use client'") || trimmed.startsWith('"use client"');
  if (!isClientModule) return [];
  const runtimeLines = content
    .split('\n')
    .filter((line) => !/^\s*import\s+type\b/.test(line))
    .join('\n');
  if (CLIENT_FORBIDDEN_IMPORT_PATTERN.test(runtimeLines)) {
    return [{ file: posix, pattern: 'Client Bundle Answer Key Reference' }];
  }
  return [];
}

function walkFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

export function collectRepoSecurityViolations(rootDir = process.cwd()) {
  const output = execSync('git ls-files', { encoding: 'utf-8', cwd: rootDir });
  const trackedFiles = output
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);

  const violations = [];

  for (const relPath of trackedFiles) {
    if (isBinaryOrMediaPath(relPath)) continue;
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf-8');
    violations.push(...scanContentForSecrets(relPath, content));
  }

  for (const publicRel of ['apps/web/public', 'apps/admin/public']) {
    for (const fullPath of walkFiles(path.join(rootDir, publicRel))) {
      const rel = toPosix(path.relative(rootDir, fullPath));
      if (isBinaryOrMediaPath(rel)) continue;
      const content = fs.readFileSync(fullPath, 'utf-8');
      violations.push(...scanPublicAssetForAnswerKeys(rel, content));
    }
  }

  for (const webClientDir of ['apps/web/app', 'apps/web/components', 'apps/web/data']) {
    for (const fullPath of walkFiles(path.join(rootDir, webClientDir))) {
      const rel = toPosix(path.relative(rootDir, fullPath));
      const content = fs.readFileSync(fullPath, 'utf-8');
      violations.push(...scanClientModuleForAnswerKeyImports(rel, content));
    }
  }

  return { trackedCount: trackedFiles.length, violations };
}

function main() {
  let result;
  try {
    result = collectRepoSecurityViolations(process.cwd());
  } catch (err) {
    console.error('Error running secret & hygiene check:', err);
    process.exit(1);
  }

  if (result.violations.length > 0) {
    console.error('❌ Potential secrets or answer-key leaks detected:');
    for (const v of result.violations) {
      console.error(`  - [${v.pattern}] in ${v.file}`);
    }
    process.exit(1);
  }

  console.log(
    `✓ check:secrets passed: ${result.trackedCount} tracked files scanned. No secrets or public answer-key leaks found.`,
  );
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invokedPath) {
  main();
}
