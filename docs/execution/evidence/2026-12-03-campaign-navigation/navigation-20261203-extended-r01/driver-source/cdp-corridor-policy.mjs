// Input-only choices; never mutates the game snapshot.
const CROWD_WEAPONS = ['aa12', 'shotgun', 'gatling', 'tesla', 'rifle', 'ak47', 'smg', 'm16a4', 'dual_uzi', 'rpg', 'm79', 'barrett', 'railgun', 'pistol'];

export function selectCorridorWeapon(state, nearestEnemyX) {
  const order = CROWD_WEAPONS.filter(id => state.ownedWeapons.includes(id));
  if (!state.reloading) return order[0] ?? state.weapon.id;
  if (!(nearestEnemyX < 300)) return state.weapon.id;
  const loaded = order.find(id => id !== state.weapon.id && state.weaponStatuses.some(status => status.weaponId === id && status.ammoInMag > 0));
  return loaded ?? state.weapon.id;
}

export async function aimWhileCorridorRuns(move, snapshot) {
  try {
    await move();
    return true;
  } catch (error) {
    // A natural terminal transition can destroy the camera between sampling and input.
    const current = await snapshot();
    if (current.corridor && ['dead', 'breached', 'checkpoint'].includes(current.corridor.phase)) return false;
    throw error;
  }
}
