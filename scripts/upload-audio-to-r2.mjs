/* global process, console */
import fs from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const ROOT_DIR = process.cwd();
const ENV_PATH = path.join(ROOT_DIR, '.env');
const AUDIO_ROOT_DIR = path.join(ROOT_DIR, 'apps', 'web', 'public', 'audio');
const PUBLISHED_AUDIO_DIRS = ['osd-b1', 'osd-b2', 'goethe-b1', 'diktat'];
const DEFAULT_BUCKET_NAME = 'shd-audio-tuhoctiengduc';
const CACHE_CONTROL_VALUE = 'public, max-age=31536000, immutable';
const DEFAULT_CONCURRENCY = 8;

function stripWrappingQuotes(value) {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }
  return value;
}

function loadDotEnv(envFilePath) {
  const parsed = {};
  if (!fs.existsSync(envFilePath)) {
    return parsed;
  }

  const lines = fs.readFileSync(envFilePath, 'utf-8').split(/\r?\n/u);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    const rawValue = trimmed.slice(eqIndex + 1).trim();
    if (key) {
      parsed[key] = stripWrappingQuotes(rawValue);
    }
  }
  return parsed;
}

function readConfig() {
  const dotEnv = loadDotEnv(ENV_PATH);
  const getEnv = (key) => {
    const runtimeVal = process.env[key]?.trim();
    if (runtimeVal) return runtimeVal;
    return dotEnv[key]?.trim() ?? '';
  };

  return {
    endpoint: getEnv('R2_S3_ENDPOINT'),
    accessKeyId: getEnv('R2_ACCESS_KEY_ID'),
    secretAccessKey: getEnv('R2_SECRET_ACCESS_KEY'),
    bucketName: getEnv('R2_BUCKET_NAME') || DEFAULT_BUCKET_NAME,
    dryRun: process.argv.includes('--dry-run'),
    concurrency: resolveConcurrency(),
  };
}

function resolveConcurrency() {
  const arg = process.argv.find((item) => item.startsWith('--concurrency='));
  const raw = arg ? Number.parseInt(arg.split('=')[1] ?? '', 10) : DEFAULT_CONCURRENCY;
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_CONCURRENCY;
  return Math.min(raw, 20);
}

async function collectAudioFiles(dirPath, rootRelativePrefix, results) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.toLowerCase().startsWith('raw-')) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);
    const keyPart = path.posix.join(rootRelativePrefix, entry.name);

    if (entry.isDirectory()) {
      await collectAudioFiles(fullPath, keyPart, results);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.mp3')) {
      const fileStat = await stat(fullPath);
      results.push({
        folder: rootRelativePrefix.split('/')[0] ?? rootRelativePrefix,
        key: keyPart,
        fullPath,
        size: fileStat.size,
      });
    }
  }
}

async function scanPublishableAudioFiles() {
  if (!fs.existsSync(AUDIO_ROOT_DIR)) {
    throw new Error(`Thư mục âm thanh không tồn tại: ${AUDIO_ROOT_DIR}`);
  }

  const files = [];
  for (const dirName of PUBLISHED_AUDIO_DIRS) {
    if (dirName.toLowerCase().startsWith('raw-')) continue;
    const dirPath = path.join(AUDIO_ROOT_DIR, dirName);
    if (!fs.existsSync(dirPath)) continue;
    await collectAudioFiles(dirPath, dirName, files);
  }
  return files;
}

function isNotFoundError(err) {
  if (!err || typeof err !== 'object') return false;
  const status = err.$metadata?.httpStatusCode;
  return status === 404 || err.name === 'NotFound' || err.name === 'NoSuchKey';
}

async function syncSingleFile(client, bucketName, fileItem) {
  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: fileItem.key,
      }),
    );

    if (head.ContentLength === fileItem.size) {
      return { status: 'skipped', item: fileItem };
    }
  } catch (err) {
    if (!isNotFoundError(err)) {
      throw err;
    }
  }

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: fileItem.key,
      Body: fs.createReadStream(fileItem.fullPath),
      ContentLength: fileItem.size,
      ContentType: 'audio/mpeg',
      CacheControl: CACHE_CONTROL_VALUE,
    }),
  );

  return { status: 'uploaded', item: fileItem };
}

function formatSizeMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function printSummaryReport(files, statsByFolder, durationMs, bucketName, dryRun) {
  const rows = [];
  let totalFiles = 0;
  let totalUploaded = 0;
  let totalSkipped = 0;
  let totalFailed = 0;
  let totalBytes = 0;

  for (const dirName of PUBLISHED_AUDIO_DIRS) {
    const folderStats = statsByFolder.get(dirName);
    if (!folderStats) continue;
    rows.push({
      'Thư mục': `${dirName}/`,
      'Tổng file': folderStats.total,
      'Đã tải lên': folderStats.uploaded,
      'Bỏ qua (khớp)': folderStats.skipped,
      'Lỗi': folderStats.failed,
      'Dung lượng': formatSizeMb(folderStats.bytes),
    });
    totalFiles += folderStats.total;
    totalUploaded += folderStats.uploaded;
    totalSkipped += folderStats.skipped;
    totalFailed += folderStats.failed;
    totalBytes += folderStats.bytes;
  }

  rows.push({
    'Thư mục': 'TỔNG CỘNG',
    'Tổng file': totalFiles,
    'Đã tải lên': totalUploaded,
    'Bỏ qua (khớp)': totalSkipped,
    'Lỗi': totalFailed,
    'Dung lượng': formatSizeMb(totalBytes),
  });

  console.log('');
  console.log(
    `=== BÁO CÁO ĐỒNG BỘ AUDIO -> CLOUDFLARE R2 [${bucketName}]${dryRun ? ' (DRY RUN)' : ''} ===`,
  );
  console.table(rows);
  console.log(
    `Hoàn tất sau ${(durationMs / 1000).toFixed(2)}s — Quét ${files.length} file MP3.`,
  );
}

async function run() {
  const startedAt = Date.now();
  const config = readConfig();
  const files = await scanPublishableAudioFiles();

  const statsByFolder = new Map();
  for (const dirName of PUBLISHED_AUDIO_DIRS) {
    statsByFolder.set(dirName, {
      total: 0,
      uploaded: 0,
      skipped: 0,
      failed: 0,
      bytes: 0,
    });
  }

  for (const file of files) {
    const entry = statsByFolder.get(file.folder);
    if (entry) {
      entry.total += 1;
      entry.bytes += file.size;
    }
  }

  if (files.length === 0) {
    console.log('⚠️ Không tìm thấy file .mp3 nào trong các thư mục xuất bản.');
    return;
  }

  if (config.dryRun) {
    console.log(`🔍 Dry run: Đã quét ${files.length} file .mp3 sạch (bỏ qua raw-*).`);
    console.log('Ví dụ key sẽ upload:', files.slice(0, 5).map((f) => f.key).join(', '));
    printSummaryReport(files, statsByFolder, Date.now() - startedAt, config.bucketName, true);
    return;
  }

  const missingVars = [];
  if (!config.endpoint) missingVars.push('R2_S3_ENDPOINT');
  if (!config.accessKeyId) missingVars.push('R2_ACCESS_KEY_ID');
  if (!config.secretAccessKey) missingVars.push('R2_SECRET_ACCESS_KEY');

  if (missingVars.length > 0) {
    console.error(
      `❌ Thiếu biến môi trường Cloudflare R2 trong .env: ${missingVars.join(', ')}`,
    );
    console.error('Vui lòng cấu hình đầy đủ 4 biến R2_S3_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME trước khi upload.');
    process.exit(1);
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  console.log(
    `🚀 Bắt đầu đồng bộ ${files.length} file .mp3 lên bucket [${config.bucketName}] (concurrency=${config.concurrency})...`,
  );

  let nextIndex = 0;
  let processed = 0;
  const failures = [];

  async function worker() {
    while (true) {
      const currentIdx = nextIndex;
      nextIndex += 1;
      if (currentIdx >= files.length) break;

      const fileItem = files[currentIdx];
      const folderStats = statsByFolder.get(fileItem.folder);

      try {
        const result = await syncSingleFile(client, config.bucketName, fileItem);
        if (folderStats) {
          if (result.status === 'skipped') {
            folderStats.skipped += 1;
          } else {
            folderStats.uploaded += 1;
          }
        }
      } catch (err) {
        if (folderStats) {
          folderStats.failed += 1;
        }
        failures.push({
          key: fileItem.key,
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        processed += 1;
        if (processed % 50 === 0 || processed === files.length) {
          console.log(`   Tiến độ: ${processed}/${files.length} file...`);
        }
      }
    }
  }

  const workers = Array.from({ length: Math.min(config.concurrency, files.length) }, () => worker());
  await Promise.all(workers);

  printSummaryReport(files, statsByFolder, Date.now() - startedAt, config.bucketName, false);

  if (failures.length > 0) {
    console.error('❌ Danh sách file upload thất bại:');
    for (const failure of failures.slice(0, 20)) {
      console.error(`  - ${failure.key}: ${failure.message}`);
    }
    if (failures.length > 20) {
      console.error(`  ... và ${failures.length - 20} file lỗi khác.`);
    }
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('❌ Lỗi khi upload audio lên Cloudflare R2:', err instanceof Error ? err.message : err);
  process.exit(1);
});
