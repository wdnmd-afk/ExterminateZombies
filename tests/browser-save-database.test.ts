import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserSaveDatabase } from '../src/systems/BrowserSaveDatabase';

afterEach(() => vi.unstubAllGlobals());

describe('数据库不可用时的待写恢复', () => {
  it.each(['missing', 'blocked'])('%s 数据库仍保留旧进度与更新的待写值，不阻塞启动', async kind => {
    const local = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => local.get(key) ?? null, setItem: (key: string, value: string) => local.set(key, value), removeItem: (key: string) => local.delete(key) } });
    vi.stubGlobal('indexedDB', kind === 'missing' ? undefined : { open: () => { throw new Error('blocked by browser'); } });
    const database = new BrowserSaveDatabase();
    database.write('campaignRecords', '{"level_1":{"clears":1}}');
    database.write('lastCampaignLevel', '"level_2"');
    const data = await database.initialize({ lastCampaignLevel: '"level_1"', keybinds: '{}' });
    expect(data.lastCampaignLevel).toBe('"level_2"');
    expect(data.keybinds).toBe('{}');
    expect(database.getStatus()).toBe('fallback');
    expect(await database.flush()).toBe(false);
    const restarted = new BrowserSaveDatabase();
    expect((await restarted.initialize({})).campaignRecords).toBe(data.campaignRecords);
  });
});
