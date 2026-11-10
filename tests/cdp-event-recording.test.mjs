import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { snapshotExpression } from '../scripts/cdp-acceptance-session.mjs';

describe('终局奖励事件留存', () => {
  for (const terminal of ['LevelClearScene', 'GameOverScene', 'FrenzyResultScene']) {
    it(`${terminal} 在终局早退之前仍取出最后一帧事件`, () => {
      const event = { levelId: 'level_4', waveIndex: 4, type: 'pickup', payload: { title: '阶段补给 · AA-12' } };
      const metadata = { queue: [event] };
      const scene = {
        time: { now: 1000 },
        physics: { world: null },
        getState: () => ({ mode: 'level', levelId: 'level_4', waveIndex: 4, stats: {}, player: { activeEnhancements: new Set() } }),
        getCombatDiagnostics: () => ({ gameEnded: true }),
        getScriptedMomentDiagnostics: () => ({ configured: [], fired: [], props: [] }),
      };
      const window = {
        __ACCEPTANCE__: metadata,
        __GAME__: {
          loop: { time: 1000, frame: 60, actualFps: 60 },
          scale: { gameSize: { width: 1280, height: 720 } },
          scene: { getScene: () => scene, getScenes: () => [{ sys: { settings: { key: terminal } } }] },
        },
      };
      const snapshot = new Function('window', `return ${snapshotExpression}`)(window);
      assert.deepEqual(snapshot.events, [event]);
      assert.deepEqual(metadata.queue, []);
      assert.equal(snapshot.state.levelId, 'level_4');
    });
  }
});
