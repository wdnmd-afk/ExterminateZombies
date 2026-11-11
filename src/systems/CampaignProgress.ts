import { campaignLevelNumber } from '../config/campaignProgression';

export interface CampaignLevelRecord {
  attempts: number;
  clears: number;
  bestScore: number;
  bestTimeMs: number;
  furthestWave: number;
  lastPlayedAt: number;
}

export type CampaignRecords = Record<string, CampaignLevelRecord>;

export function normalizeCampaignRecords(value: unknown): CampaignRecords {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const records: CampaignRecords = {};
  for (const [levelId, candidate] of Object.entries(value)) {
    if (campaignLevelNumber(levelId) === null || !candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const source = candidate as Record<string, unknown>;
    const integer = (key: string) => typeof source[key] === 'number' && Number.isSafeInteger(source[key]) && source[key] >= 0 ? source[key] as number : 0;
    records[levelId] = { attempts: integer('attempts'), clears: integer('clears'), bestScore: integer('bestScore'), bestTimeMs: integer('bestTimeMs'), furthestWave: integer('furthestWave'), lastPlayedAt: integer('lastPlayedAt') };
  }
  return records;
}

export function updateCampaignRecord(records: CampaignRecords, levelId: string, update: { attempt?: boolean; wave?: number; score?: number; elapsedMs?: number; cleared?: boolean }, now = Date.now()): CampaignRecords {
  if (campaignLevelNumber(levelId) === null) return records;
  const previous = records[levelId] ?? { attempts: 0, clears: 0, bestScore: 0, bestTimeMs: 0, furthestWave: 0, lastPlayedAt: 0 };
  const elapsed = Number.isFinite(update.elapsedMs) ? Math.max(0, Math.round(update.elapsedMs!)) : 0;
  const score = Number.isFinite(update.score) ? Math.max(0, Math.floor(update.score!)) : 0;
  const wave = Number.isFinite(update.wave) ? Math.max(0, Math.floor(update.wave!)) : 0;
  return { ...records, [levelId]: {
    attempts: previous.attempts + (update.attempt ? 1 : 0),
    clears: previous.clears + (update.cleared ? 1 : 0),
    bestScore: Math.max(previous.bestScore, score),
    bestTimeMs: update.cleared && elapsed > 0 ? previous.bestTimeMs > 0 ? Math.min(previous.bestTimeMs, elapsed) : elapsed : previous.bestTimeMs,
    furthestWave: Math.max(previous.furthestWave, wave),
    lastPlayedAt: Math.max(previous.lastPlayedAt, Math.floor(now)),
  } };
}
