import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  auditEvidenceDirectory,
  classifyEvidenceFile,
} from '../scripts/audit-evidence-storage.mjs';

describe('证据存储只读治理工具', () => {
  it('准确区分结构化数据、关键截图与可归档过程截图', () => {
    assert.equal(classifyEvidenceFile('batch-a/summary.json'), 'structured');
    assert.equal(classifyEvidenceFile('batch-a/level-30-attempt-1-result.png'), 'critical-png');
    assert.equal(classifyEvidenceFile('batch-a/contact-sheet.png'), 'critical-png');
    assert.equal(classifyEvidenceFile('batch-a/driver-failure.png'), 'critical-png');
    assert.equal(classifyEvidenceFile('batch-a/level-27-stage-2-1-44.png'), 'process-png');
    assert.equal(classifyEvidenceFile('batch-a/frenzy-objectives-5.png'), 'process-png');
    assert.equal(classifyEvidenceFile('batch-a/misc-frame.png'), 'other-png');
  });

  it('按批次汇总体积、计算可归档过程 PNG 并按需附带 SHA-256，全程只读不改写文件', () => {
    const root = mkdtempSync(join(tmpdir(), 'ez-evidence-audit-'));
    mkdirSync(join(root, 'batch-heavy'), { recursive: true });
    mkdirSync(join(root, 'batch-light'), { recursive: true });
    writeFileSync(join(root, 'batch-heavy', 'summary.json'), '{"ok":true}');
    writeFileSync(join(root, 'batch-heavy', 'level-30-attempt-1-result.png'), Buffer.alloc(120, 1));
    writeFileSync(join(root, 'batch-heavy', 'level-30-stage-3-1-12.png'), Buffer.alloc(500, 2));
    writeFileSync(join(root, 'batch-light', 'report.md'), '# ok');

    const report = auditEvidenceDirectory(root, { includeHash: true });
    assert.equal(report.readOnly, true);
    assert.equal(report.totals.files, 4);
    assert.equal(report.estimatedReclaimableProcessPngFiles, 1);
    assert.equal(report.estimatedReclaimableProcessPngBytes, 500);
    assert.equal(report.byBatch[0].batch, 'batch-heavy');
    assert.equal(report.archiveCandidates.length, 1);
    assert.equal(report.archiveCandidates[0].path, 'batch-heavy/level-30-stage-3-1-12.png');
    assert.equal(report.archiveCandidates[0].sha256.length, 64);
  });
});
