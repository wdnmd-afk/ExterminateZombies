import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { DamageNumberManager } from '../src/systems/DamageNumberManager';
import { CorpseLayer } from '../src/systems/CorpseLayer';
import { AreaEffectFactory } from '../src/systems/AreaEffectFactory';
import type { Player } from '../src/entities/Player';
import type { Zombie } from '../src/entities/Zombie';
import type { Prop } from '../src/entities/Prop';

vi.mock('phaser', () => ({
  default: {
    Math: {
      Between: (min: number) => min,
      FloatBetween: (min: number) => min,
    },
    Display: {
      Color: {
        ValueToColor: (value: number) => ({
          darken: (amount: number) => ({ color: Math.max(0, value - amount) }),
        }),
      },
    },
  },
}));

vi.mock('../src/systems/SoundManager', () => ({
  SoundManager: {
    playAt: vi.fn(),
    startLoopAt: vi.fn(() => null),
    stopLoop: vi.fn(),
  },
}));

function createFakeText() {
  const obj = {
    x: 0,
    y: 0,
    text: '',
    active: false,
    visible: false,
    setDepth: vi.fn(() => obj),
    setStyle: vi.fn(() => obj),
    setText: vi.fn((value: string) => { obj.text = value; return obj; }),
    setPosition: vi.fn((x: number, y: number) => { obj.x = x; obj.y = y; return obj; }),
    setOrigin: vi.fn(() => obj),
    setAlpha: vi.fn(() => obj),
    setScale: vi.fn(() => obj),
    setActive: vi.fn((value: boolean) => { obj.active = value; return obj; }),
    setVisible: vi.fn((value: boolean) => { obj.visible = value; return obj; }),
    destroy: vi.fn(),
  };
  return obj;
}

function createFakeSprite() {
  const obj = {
    x: 0,
    y: 0,
    active: false,
    visible: false,
    setDepth: vi.fn(() => obj),
    setTexture: vi.fn(() => obj),
    setOrigin: vi.fn(() => obj),
    setPosition: vi.fn((x: number, y: number) => { obj.x = x; obj.y = y; return obj; }),
    setScale: vi.fn(() => obj),
    setRotation: vi.fn(() => obj),
    setTint: vi.fn(() => obj),
    setAlpha: vi.fn(() => obj),
    setActive: vi.fn((value: boolean) => { obj.active = value; return obj; }),
    setVisible: vi.fn((value: boolean) => { obj.visible = value; return obj; }),
    destroy: vi.fn(),
  };
  return obj;
}

function createFakeCircle() {
  const obj = {
    setDepth: vi.fn(() => obj),
    setStrokeStyle: vi.fn(() => obj),
    setRadius: vi.fn(() => obj),
    destroy: vi.fn(),
  };
  return obj;
}

describe('DamageNumberManager 样式缓存与池幂等', () => {
  it('同种类复用跳过重复 setStyle，且重复触发 onComplete 不会双倍入池', () => {
    const texts: ReturnType<typeof createFakeText>[] = [];
    const onCompletes: Array<() => void> = [];
    const scene = {
      add: {
        text: vi.fn(() => {
          const t = createFakeText();
          texts.push(t);
          return t;
        }),
      },
      tweens: {
        killTweensOf: vi.fn(),
        add: vi.fn((config: { onComplete?: () => void }) => {
          if (config.onComplete) onCompletes.push(config.onComplete);
        }),
      },
    } as unknown as Phaser.Scene;

    const manager = new DamageNumberManager(scene);
    manager.show(100, 100, 45, 'normal');
    expect(manager.activeCount).toBe(1);
    expect(texts[0].setStyle).toHaveBeenCalledTimes(1);

    // 连续触发两次完成回调，验证 release 幂等不把同一对象压入 pool 两次。
    onCompletes[0]();
    onCompletes[0]();
    expect(manager.activeCount).toBe(0);

    // 再次显示同为 normal：复用原 Text 且不再重调 setStyle。
    manager.show(120, 120, 50, 'normal');
    expect(texts).toHaveLength(1);
    expect(texts[0].setStyle).toHaveBeenCalledTimes(1);

    // 同时借出第二个数字：由于没有重复入池，应新建第二个实例而非撞到第一个活跃对象。
    manager.show(140, 140, 90, 'critical');
    expect(texts).toHaveLength(2);
    expect(manager.activeCount).toBe(2);
    expect(texts[1].setStyle).toHaveBeenCalledTimes(1);
  });
});

describe('CorpseLayer 压暗色缓存与池幂等', () => {
  it('重复 release 幂等不污染对象池，同色残影正常复用', () => {
    const sprites: ReturnType<typeof createFakeSprite>[] = [];
    const onCompletes: Array<() => void> = [];
    const scene = {
      add: {
        sprite: vi.fn(() => {
          const s = createFakeSprite();
          sprites.push(s);
          return s;
        }),
      },
      tweens: {
        killTweensOf: vi.fn(),
        add: vi.fn((config: { onComplete?: () => void }) => {
          if (config.onComplete) onCompletes.push(config.onComplete);
        }),
      },
    } as unknown as Phaser.Scene;

    const layer = new CorpseLayer(scene);
    const snapshot = { textureKey: 'walker', frameName: 0, scale: 1, rotation: 0, originY: 0.5, tint: 0x88aa88 };
    layer.spawn(100, 100, snapshot, null, 0);
    expect(layer.activeCount).toBe(1);

    onCompletes[0]();
    onCompletes[0]();
    expect(layer.activeCount).toBe(0);

    layer.spawn(120, 120, snapshot, null, 0);
    layer.spawn(140, 140, snapshot, null, 0);
    expect(sprites).toHaveLength(2);
    expect(layer.activeCount).toBe(2);
  });
});

describe('AreaEffectFactory 阻挡区子表与敌方爆发 Tween 清理', () => {
  it('无阻挡区时直接短路，阻挡区创建、刷新与到期后状态严格同步', () => {
    let now = 1000;
    const killTweensOf = vi.fn();
    const scene = {
      time: { get now() { return now; } },
      add: { circle: vi.fn(() => createFakeCircle()) },
      tweens: { add: vi.fn(), killTweensOf },
    } as unknown as Phaser.Scene;

    const factory = new AreaEffectFactory({
      scene,
      player: { x: 0, y: 0 } as Player,
      getZombies: () => [] as Zombie[],
      getProps: () => [] as Prop[],
      damageZombie: vi.fn(),
      damagePlayer: vi.fn(),
      detonateProp: vi.fn(),
    });

    // 纯火焰区不进入阻挡子表
    factory.linger(200, 200, {
      kind: 'fire',
      duration: 2000,
      radius: 60,
      color: 0xff6622,
      playLoop: false,
    });
    expect(factory.isEnemyBlocked(200, 200)).toBe(false);

    // 粉尘阻挡区生效并在到期后移除
    factory.linger(300, 300, {
      kind: 'dust',
      duration: 1500,
      radius: 50,
      color: 0xdddddd,
      blocksEnemies: true,
    });
    expect(factory.isEnemyBlocked(310, 310)).toBe(true);
    expect(factory.isEnemyBlocked(500, 500)).toBe(false);

    now = 2600;
    factory.update(now);
    expect(factory.isEnemyBlocked(310, 310)).toBe(false);

    // 敌方爆发在源死亡提前取消时，先停止扩散环 Tween 再销毁对象
    let alive = true;
    factory.scheduleEnemyBlast(400, 400, 80, 20, 1000, () => alive);
    alive = false;
    factory.update(now + 100);
    expect(killTweensOf).toHaveBeenCalledTimes(1);
    expect(factory.getActiveCounts().enemyBlasts).toBe(0);
  });

  it('爆炸大字走轻量池复用且受 8 枚并发上限约束，destroy 时全部销毁', () => {
    const texts: Array<ReturnType<typeof createFakeText> & { setFontSize: ReturnType<typeof vi.fn>; setRotation: ReturnType<typeof vi.fn> }> = [];
    const onCompletes: Array<() => void> = [];
    const scene = {
      time: { now: 1000 },
      add: {
        circle: vi.fn(() => createFakeCircle()),
        text: vi.fn(() => {
          const t = Object.assign(createFakeText(), {
            setFontSize: vi.fn(() => t),
            setRotation: vi.fn(() => t),
          });
          texts.push(t);
          return t;
        }),
      },
      tweens: {
        add: vi.fn((cfg: { onComplete?: () => void }) => {
          if (cfg.onComplete) onCompletes.push(cfg.onComplete);
        }),
        killTweensOf: vi.fn(),
      },
    } as unknown as Phaser.Scene;

    const factory = new AreaEffectFactory({
      scene,
      player: { x: 900, y: 900 } as Player,
      getZombies: () => [] as Zombie[],
      getProps: () => [] as Prop[],
      damageZombie: vi.fn(),
      damagePlayer: vi.fn(),
      detonateProp: vi.fn(),
    });

    // 连爆 10 次只创建 8 枚大字
    for (let i = 0; i < 10; i += 1) {
      factory.explode(100 + i * 10, 100, { kind: 'explosion', damage: 50, radius: 120 });
    }
    expect(texts).toHaveLength(8);

    // 回收全部后再次爆炸直接复用池中对象，不再新建
    for (const finish of onCompletes) finish();
    factory.explode(200, 200, { kind: 'explosion', damage: 50, radius: 120 });
    expect(texts).toHaveLength(8);

    factory.destroy();
    expect(texts.every((t) => t.destroy.mock.calls.length === 1)).toBe(true);
  });
});
