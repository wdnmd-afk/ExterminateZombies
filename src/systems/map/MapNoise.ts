/**
 * 确定性随机数、多尺度分形噪声（FBM）与颜色工具。
 * 全部计算纯数学零外部依赖，确保同一关卡每次进入生成逐像素一致的战场质感。
 */

export type Rng = () => number;

export function createDeterministicRng(seedText: string): Rng {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519);
    seed = Math.imul(seed ^ (seed >>> 13), 3266489917);
    return ((seed ^= seed >>> 16) >>> 0) / 4294967296;
  };
}

export function hashSeedInt(seedText: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hashGrid2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hashGrid2D(ix, iy, seed);
  const v10 = hashGrid2D(ix + 1, iy, seed);
  const v01 = hashGrid2D(ix, iy + 1, seed);
  const v11 = hashGrid2D(ix + 1, iy + 1, seed);
  const top = v00 + (v10 - v00) * fx;
  const bottom = v01 + (v11 - v01) * fx;
  return top + (bottom - top) * fy;
}

/** 3 层八度分形噪声，返回 [0, 1] 区间，用于消除机械平铺感。 */
export function fbm2D(x: number, y: number, seed: number, octaves = 3): number {
  let total = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let maxAmplitude = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise2D(x * frequency, y * frequency, seed + octave * 1013) * amplitude;
    maxAmplitude += amplitude;
    amplitude *= 0.5;
    frequency *= 2.02;
  }
  return maxAmplitude > 0 ? total / maxAmplitude : 0.5;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: number): RgbColor {
  return {
    r: (hex >>> 16) & 0xff,
    g: (hex >>> 8) & 0xff,
    b: hex & 0xff,
  };
}

export function rgba(hex: number, alpha = 1): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

/** 估算颜色相对感知明度（0~1），供单测校验地面亮度不越过战术可读性上限。 */
export function relativeLuminance(hex: number): number {
  const { r, g, b } = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
