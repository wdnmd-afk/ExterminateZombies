import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const STRUCTURED_EXTENSIONS = new Set(['.json', '.jsonl', '.txt', '.md', '.mjs', '.csv']);

/**
 * 识别属于核心结论、失败现场或总览联系表的关键截图；
 * 其余高频过程帧截图（如 `*-stage-*.png`、`*-objectives-*.png`）归为可外部归档候选。
 */
const CRITICAL_PNG_PATTERNS = [
  /result\.png$/i,
  /contact-sheet\.png$/i,
  /failure\.png$/i,
  /stall.*\.png$/i,
  /boot-menu\.png$/i,
  /production-gameplay-(start|final)\.png$/i,
  /-(before|after)\.png$/i,
];

const PROCESS_PNG_PATTERNS = [
  /-stage-\d+-\d+-\d+\.png$/i,
  /-objectives-\d+\.png$/i,
  /production-gameplay-\d+\.png$/i,
];

const toSlash = (path) => path.split(sep).join('/');

/**
 * 对证据目录下的单个文件做只读分类：
 * - `structured`：JSON / JSONL / 文本 / 脚本 / 清单等核心数据；
 * - `critical-png`：结算、联系表、首末帧与失败现场关键截图；
 * - `process-png`：高频过程采样截图（仓外归档首选候选）；
 * - `other-png`：其余截图（默认保守保留，待人工复核）；
 * - `other`：其他文件。
 */
export function classifyEvidenceFile(relativePath) {
  const ext = extname(relativePath).toLowerCase();
  if (STRUCTURED_EXTENSIONS.has(ext)) return 'structured';
  if (ext !== '.png') return 'other';

  const name = basename(relativePath);
  if (CRITICAL_PNG_PATTERNS.some((pattern) => pattern.test(name))) return 'critical-png';
  if (PROCESS_PNG_PATTERNS.some((pattern) => pattern.test(name))) return 'process-png';
  return 'other-png';
}

function collectFiles(rootDir) {
  const results = [];
  if (!existsSync(rootDir)) return results;

  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const fullPath = join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile()) {
        results.push({
          fullPath,
          relativePath: toSlash(relative(rootDir, fullPath)),
          bytes: lstatSync(fullPath).size,
        });
      }
    }
  };
  visit(rootDir);
  return results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

/**
 * 只读扫描证据根目录，按批次目录与文件类别输出汇总报告与可外部归档候选列表。
 * 绝不执行删除、移动或改写历史操作。
 */
export function auditEvidenceDirectory(evidenceRoot, options = {}) {
  const includeHash = options.includeHash === true;
  const files = collectFiles(evidenceRoot);

  const totals = {
    files: 0,
    bytes: 0,
    byCategory: {
      structured: { files: 0, bytes: 0 },
      'critical-png': { files: 0, bytes: 0 },
      'process-png': { files: 0, bytes: 0 },
      'other-png': { files: 0, bytes: 0 },
      other: { files: 0, bytes: 0 },
    },
  };
  const byBatchMap = new Map();
  const archiveCandidates = [];

  for (const file of files) {
    const category = classifyEvidenceFile(file.relativePath);
    const batch = file.relativePath.includes('/') ? file.relativePath.split('/')[0] : '(root)';
    totals.files += 1;
    totals.bytes += file.bytes;
    totals.byCategory[category].files += 1;
    totals.byCategory[category].bytes += file.bytes;

    let batchEntry = byBatchMap.get(batch);
    if (!batchEntry) {
      batchEntry = {
        batch,
        files: 0,
        bytes: 0,
        processPngFiles: 0,
        processPngBytes: 0,
        criticalPngFiles: 0,
        structuredFiles: 0,
      };
      byBatchMap.set(batch, batchEntry);
    }
    batchEntry.files += 1;
    batchEntry.bytes += file.bytes;
    if (category === 'process-png') {
      batchEntry.processPngFiles += 1;
      batchEntry.processPngBytes += file.bytes;
      archiveCandidates.push({
        path: file.relativePath,
        bytes: file.bytes,
        ...(includeHash
          ? { sha256: createHash('sha256').update(readFileSync(file.fullPath)).digest('hex') }
          : {}),
      });
    } else if (category === 'critical-png') {
      batchEntry.criticalPngFiles += 1;
    } else if (category === 'structured') {
      batchEntry.structuredFiles += 1;
    }
  }

  const byBatch = [...byBatchMap.values()].sort((a, b) => b.bytes - a.bytes);
  return {
    readOnly: true,
    createdAt: new Date().toISOString(),
    evidenceRoot: toSlash(resolve(evidenceRoot)),
    totals,
    estimatedReclaimableProcessPngBytes: totals.byCategory['process-png'].bytes,
    estimatedReclaimableProcessPngFiles: totals.byCategory['process-png'].files,
    byBatch,
    archiveCandidates,
    notice: '仅作只读统计与候选清单导出，不会删除任何文件或改写 Git 历史。',
  };
}

function main() {
  const args = process.argv.slice(2);
  let evidenceRoot = 'docs/execution/evidence';
  let outputPath = null;
  let includeHash = false;

  for (const arg of args) {
    if (arg === '--hash') {
      includeHash = true;
    } else if (arg.startsWith('--root=')) {
      evidenceRoot = arg.slice('--root='.length);
    } else if (arg.startsWith('--out=')) {
      outputPath = arg.slice('--out='.length);
    }
  }

  const report = auditEvidenceDirectory(resolve(evidenceRoot), { includeHash });
  if (outputPath) {
    const resolvedOut = resolve(outputPath);
    mkdirSync(dirname(resolvedOut), { recursive: true });
    writeFileSync(resolvedOut, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  }
  console.log(JSON.stringify({
    readOnly: report.readOnly,
    totals: report.totals,
    estimatedReclaimableProcessPngFiles: report.estimatedReclaimableProcessPngFiles,
    estimatedReclaimableProcessPngBytes: report.estimatedReclaimableProcessPngBytes,
    topBatches: report.byBatch.slice(0, 8),
    ...(outputPath ? { outputPath } : {}),
  }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
