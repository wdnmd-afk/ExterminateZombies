import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === 'assets') return [];
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sources(path) : entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('全局移除镜头震动', () => {
  it('运行时代码不再调用相机震动或旧震屏入口', () => {
    for (const path of sources('src')) expect(readFileSync(path, 'utf8'), path).not.toMatch(/\.shake\s*\(|applyFeedbackShake|resolveShake/);
  });
  it('设置页不再提供可重新开启的震屏按钮', () => {
    expect(readFileSync('src/scenes/SettingsScene.ts', 'utf8')).not.toContain("key: 'shake'");
  });
});
