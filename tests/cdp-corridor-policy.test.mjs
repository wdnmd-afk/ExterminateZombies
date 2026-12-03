import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aimWhileCorridorRuns, selectCorridorWeapon } from '../scripts/cdp-corridor-policy.mjs';

test('critical reload selects a loaded crowd weapon before the fixed pistol slot', () => {
  const state = { weapon: { id: 'aa12' }, ownedWeapons: ['pistol', 'aa12', 'rifle'], reloading: true, weaponStatuses: [{ weaponId: 'pistol', ammoInMag: 7 }, { weaponId: 'aa12', ammoInMag: 0 }, { weaponId: 'rifle', ammoInMag: 30 }] };
  assert.equal(selectCorridorWeapon(state, 140), 'rifle');
  assert.equal(selectCorridorWeapon(state, 600), 'aa12');
  state.weaponStatuses[2].ammoInMag = 0;
  assert.equal(selectCorridorWeapon(state, 140), 'pistol');
});

test('an ongoing reload is kept when every other magazine is empty', () => {
  assert.equal(selectCorridorWeapon({ weapon: { id: 'shotgun' }, ownedWeapons: ['pistol', 'shotgun'], reloading: true, weaponStatuses: [{ weaponId: 'pistol', ammoInMag: 0 }, { weaponId: 'shotgun', ammoInMag: 0 }] }, 140), 'shotgun');
});

test('weapon policy uses the actually available arsenal', () => {
  assert.equal(selectCorridorWeapon({ weapon: { id: 'pistol' }, ownedWeapons: ['pistol', 'ak47', 'rpg'], reloading: false }, 500), 'ak47');
});

test('natural scene shutdown between snapshot and aiming is preserved as a terminal result', async () => {
  const gone = async () => { throw new TypeError('camera was destroyed'); };
  for (const phase of ['dead', 'breached', 'checkpoint']) assert.equal(await aimWhileCorridorRuns(gone, async () => ({ corridor: { phase } })), false);
});

test('input errors during a live round or without a terminal result still fail', async () => {
  const error = new Error('input transport failure');
  for (const state of [{ corridor: { phase: 'running' } }, { corridor: null }]) await assert.rejects(aimWhileCorridorRuns(async () => { throw error; }, async () => state), candidate => candidate === error);
  assert.equal(await aimWhileCorridorRuns(async () => {}, async () => { throw new Error('must not probe after success'); }), true);
});
