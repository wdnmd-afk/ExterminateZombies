import type { ScriptedMomentDef } from './scriptedMoments';

interface TacticalMomentPlan {
  level: number;
  name: string;
  wave: number;
  segment: number;
  title: string;
  subtitle: string;
  itemId: 'barrel_oil' | 'barrel_flour';
  points: Array<{ x: number; y: number }>;
}

const TACTICAL_MOMENT_PLANS: readonly TacticalMomentPlan[] = [
  { level: 8, name: 'research_crossing', wave: 1, segment: 1, title: '掩体接力', subtitle: '中场两侧面粉桶 · 用粉尘拖住追兵，借掩体换位', itemId: 'barrel_flour', points: [{ x: 540, y: 300 }, { x: 900, y: 360 }] },
  { level: 8, name: 'research_flanks', wave: 3, segment: 0, title: '侧翼清扫', subtitle: '研究站两翼油桶 · 拉开距离后清除绕侧敌群', itemId: 'barrel_oil', points: [{ x: 240, y: 360 }, { x: 1040, y: 360 }] },
  { level: 9, name: 'furnace_inlet', wave: 1, segment: 1, title: '炉口诱爆', subtitle: '北侧油桶 · 先离开爆炸区，再引爆聚群', itemId: 'barrel_oil', points: [{ x: 460, y: 220 }, { x: 820, y: 220 }] },
  { level: 9, name: 'furnace_retreat', wave: 3, segment: 0, title: '南侧退路', subtitle: '南侧面粉桶 · 留出粉尘撤退口，不要被爆炸追兵包围', itemId: 'barrel_flour', points: [{ x: 400, y: 520 }, { x: 880, y: 520 }] },
  { level: 10, name: 'outpost_sweep', wave: 2, segment: 0, title: '前哨清巢', subtitle: '两翼补入油桶 · 先清召唤群，别贴着桶开火', itemId: 'barrel_oil', points: [{ x: 340, y: 360 }, { x: 940, y: 360 }] },
  { level: 10, name: 'outpost_breath', wave: 4, segment: 1, title: '决战喘息', subtitle: '南部内圈面粉桶 · 压住追兵后换弹迎战母体', itemId: 'barrel_flour', points: [{ x: 530, y: 470 }, { x: 750, y: 470 }] },
  { level: 11, name: 'recovery_cover', wave: 1, segment: 0, title: '回收掩护', subtitle: '西南与东北面粉桶 · 交替截断高速侧翼', itemId: 'barrel_flour', points: [{ x: 500, y: 500 }, { x: 820, y: 260 }] },
  { level: 11, name: 'recovery_counterattack', wave: 3, segment: 1, title: '回身反击', subtitle: '错位油桶 · 拉开追兵后回身引爆，保留横向退路', itemId: 'barrel_oil', points: [{ x: 470, y: 300 }, { x: 1030, y: 420 }] },
  { level: 12, name: 'transfer_broadcast', wave: 1, segment: 1, title: '东站连火', subtitle: '东侧广播附近油桶 · 广播聚拢基础群，再从远处点火', itemId: 'barrel_oil', points: [{ x: 950, y: 360 }, { x: 840, y: 360 }] },
  { level: 12, name: 'transfer_reload', wave: 3, segment: 1, title: '转场换弹', subtitle: '西侧与南侧面粉桶 · 截断追兵，转火不受广播诱导的远程', itemId: 'barrel_flour', points: [{ x: 480, y: 430 }, { x: 820, y: 570 }] },
  { level: 13, name: 'alley_wall_charge', wave: 2, segment: 0, title: '巷口破墙', subtitle: '危墙内侧油桶 · 等敌群贴墙，再引爆压群', itemId: 'barrel_oil', points: [{ x: 430, y: 300 }, { x: 850, y: 300 }] },
  { level: 13, name: 'alley_escape', wave: 4, segment: 1, title: '缺口转移', subtitle: '两翼面粉桶 · 用粉尘争取穿越墙口的时间', itemId: 'barrel_flour', points: [{ x: 280, y: 420 }, { x: 990, y: 480 }] },
  { level: 14, name: 'culvert_split', wave: 1, segment: 2, title: '暗渠断追', subtitle: '中央障碍西侧面粉桶 · 先拖住伏地群，再处理包抄', itemId: 'barrel_flour', points: [{ x: 600, y: 300 }, { x: 420, y: 360 }] },
  { level: 14, name: 'culvert_flank', wave: 3, segment: 2, title: '错口诱爆', subtitle: '东渠与南口油桶 · 选择一侧诱爆，另一侧留作退路', itemId: 'barrel_oil', points: [{ x: 880, y: 360 }, { x: 600, y: 600 }] },
  { level: 15, name: 'armor_unload', wave: 2, segment: 0, title: '卸甲货位', subtitle: '北部货道油桶 · 将重装前排带入爆炸区', itemId: 'barrel_oil', points: [{ x: 380, y: 260 }, { x: 900, y: 260 }] },
  { level: 15, name: 'armor_dodge', wave: 4, segment: 0, title: '横移窗口', subtitle: '南部货道面粉桶 · 拖住杂兵，留出躲坦克冲锋的横向空间', itemId: 'barrel_flour', points: [{ x: 430, y: 480 }, { x: 840, y: 480 }] },
  { level: 16, name: 'quarantine_partition', wave: 1, segment: 1, title: '隔离追兵', subtitle: '中场两侧面粉桶 · 拖住近战群，先处理远程火力', itemId: 'barrel_flour', points: [{ x: 460, y: 320 }, { x: 820, y: 320 }] },
  { level: 16, name: 'quarantine_south', wave: 3, segment: 0, title: '南线反清', subtitle: '南侧错位油桶 · 绕开四角掩体后回身清群', itemId: 'barrel_oil', points: [{ x: 430, y: 600 }, { x: 900, y: 570 }] },
  { level: 17, name: 'rift_bait', wave: 1, segment: 2, title: '裂隙诱爆', subtitle: '北部碎墙间油桶 · 拉开爆炸距离，切勿原地守桶', itemId: 'barrel_oil', points: [{ x: 430, y: 280 }, { x: 880, y: 280 }] },
  { level: 17, name: 'rift_fallback', wave: 3, segment: 1, title: '后撤接力', subtitle: '南部面粉桶 · 截断追兵，保持两个阵地间的退路', itemId: 'barrel_flour', points: [{ x: 500, y: 520 }, { x: 790, y: 550 }] },
  { level: 18, name: 'lab_partition', wave: 2, segment: 1, title: '隔舱转火', subtitle: '研究站东侧面粉桶 · 拖住追兵，优先清理畸变行者', itemId: 'barrel_flour', points: [{ x: 730, y: 310 }, { x: 900, y: 390 }] },
  { level: 18, name: 'lab_crossfire', wave: 4, segment: 0, title: '分翼破阵', subtitle: '西侧与东北油桶 · 从掩体侧面点火，避免中央久留', itemId: 'barrel_oil', points: [{ x: 380, y: 350 }, { x: 870, y: 300 }] },
  { level: 19, name: 'fuel_pockets', wave: 1, segment: 0, title: '燃料口袋', subtitle: '北部两处油桶 · 聚拢重装后引爆，不要切断自己退路', itemId: 'barrel_oil', points: [{ x: 480, y: 270 }, { x: 800, y: 270 }] },
  { level: 19, name: 'fuel_escape', wave: 3, segment: 2, title: '回廊逃生', subtitle: '南部两端面粉桶 · 爆炸前先选好撤离侧', itemId: 'barrel_flour', points: [{ x: 260, y: 590 }, { x: 1030, y: 590 }] },
  { level: 20, name: 'exclusion_fuses', wave: 2, segment: 1, title: '禁区引信', subtitle: '危墙外缘油桶 · 从远处引爆，压住墙边密集群', itemId: 'barrel_oil', points: [{ x: 320, y: 380 }, { x: 960, y: 380 }] },
  { level: 20, name: 'exclusion_disengage', wave: 4, segment: 1, title: '轰炸前脱离', subtitle: '内圈面粉桶 · 拖住追兵后换位，粉尘不能挡住轰炸', itemId: 'barrel_flour', points: [{ x: 430, y: 430 }, { x: 800, y: 430 }] },
  { level: 21, name: 'counteroffensive_gap', wave: 1, segment: 0, title: '外缘开口', subtitle: '中场与东翼面粉桶 · 先拆高速包围，再向空侧移动', itemId: 'barrel_flour', points: [{ x: 480, y: 300 }, { x: 1020, y: 320 }] },
  { level: 21, name: 'counteroffensive_fire', wave: 3, segment: 2, title: '反攻火袋', subtitle: '两翼油桶 · 把追兵带离掩体后远程引爆', itemId: 'barrel_oil', points: [{ x: 260, y: 400 }, { x: 820, y: 420 }] },
  { level: 22, name: 'broadcast_fuel', wave: 2, segment: 0, title: '西站火链', subtitle: '西侧广播附近油桶 · 广播引基础群，重装仍需单独处理', itemId: 'barrel_oil', points: [{ x: 430, y: 420 }, { x: 550, y: 420 }] },
  { level: 22, name: 'broadcast_handover', wave: 4, segment: 0, title: '东站接防', subtitle: '东侧面粉桶 · 借粉尘转移到另一座广播站', itemId: 'barrel_flour', points: [{ x: 820, y: 340 }, { x: 950, y: 380 }] },
  { level: 23, name: 'collapse_wait', wave: 1, segment: 1, title: '等群压墙', subtitle: '危墙外侧油桶 · 等敌群密集再引爆，别浪费坍塌机会', itemId: 'barrel_oil', points: [{ x: 300, y: 420 }, { x: 980, y: 420 }] },
  { level: 23, name: 'collapse_crossing', wave: 3, segment: 1, title: '穿越塌口', subtitle: '西侧与东北面粉桶 · 遮断近战追击，利用墙口换位', itemId: 'barrel_flour', points: [{ x: 480, y: 380 }, { x: 800, y: 250 }] },
  { level: 24, name: 'deep_culvert_cover', wave: 2, segment: 0, title: '深渠断追', subtitle: '东部水道面粉桶 · 拖住伏地群，先清远程封路者', itemId: 'barrel_flour', points: [{ x: 760, y: 300 }, { x: 950, y: 360 }] },
  { level: 24, name: 'deep_culvert_blast', wave: 4, segment: 1, title: '渠口反清', subtitle: '西口与南侧油桶 · 保留一条水道，远程引爆追兵', itemId: 'barrel_oil', points: [{ x: 440, y: 360 }, { x: 760, y: 520 }] },
  { level: 25, name: 'hunt_side_step', wave: 1, segment: 2, title: '猎场横移', subtitle: '中场两侧面粉桶 · 拖住杂兵，清出躲冲锋的横向路线', itemId: 'barrel_flour', points: [{ x: 420, y: 370 }, { x: 860, y: 370 }] },
  { level: 25, name: 'hunt_punish', wave: 4, segment: 0, title: '落空惩罚', subtitle: '北侧错位油桶 · 保持距离，抓住冲锋落空后的开火窗口', itemId: 'barrel_oil', points: [{ x: 460, y: 170 }, { x: 860, y: 130 }] },
  { level: 26, name: 'heavy_freight_blast', wave: 2, segment: 1, title: '重装卸载', subtitle: '南部货道油桶 · 将重装引离掩体后引爆', itemId: 'barrel_oil', points: [{ x: 380, y: 440 }, { x: 900, y: 440 }] },
  { level: 26, name: 'heavy_freight_reload', wave: 4, segment: 1, title: '弹链续接', subtitle: '南部内圈面粉桶 · 拖住近战后换弹，警惕背后远程', itemId: 'barrel_flour', points: [{ x: 500, y: 450 }, { x: 810, y: 470 }] },
  { level: 27, name: 'broken_front_cover', wave: 1, segment: 0, title: '破阵转火', subtitle: '中场两翼面粉桶 · 截断近战，让火力先覆盖远程', itemId: 'barrel_flour', points: [{ x: 450, y: 360 }, { x: 830, y: 380 }] },
  { level: 27, name: 'broken_front_fuel', wave: 3, segment: 2, title: '北线回击', subtitle: '北侧碎墙间油桶 · 引重装进入后回身点火', itemId: 'barrel_oil', points: [{ x: 440, y: 180 }, { x: 790, y: 180 }] },
  { level: 28, name: 'core_lab_cover', wave: 2, segment: 0, title: '核心换位', subtitle: '中央掩体两侧面粉桶 · 暂缓近战追击，清理最远火力点', itemId: 'barrel_flour', points: [{ x: 520, y: 380 }, { x: 930, y: 370 }] },
  { level: 28, name: 'core_lab_sweep', wave: 4, segment: 2, title: '实验室清扫', subtitle: '西侧与东北油桶 · 把重装前排引出掩体再引爆', itemId: 'barrel_oil', points: [{ x: 340, y: 340 }, { x: 900, y: 290 }] },
  { level: 29, name: 'last_furnace_bait', wave: 1, segment: 1, title: '终末诱爆', subtitle: '南部内圈油桶 · 聚拢重装后清群，节省应对追兵的弹药', itemId: 'barrel_oil', points: [{ x: 470, y: 440 }, { x: 800, y: 440 }] },
  { level: 29, name: 'last_furnace_escape', wave: 3, segment: 1, title: '余烬撤离', subtitle: '南侧面粉桶 · 爆炸后截断追击，不在烟尘边原地换弹', itemId: 'barrel_flour', points: [{ x: 430, y: 550 }, { x: 850, y: 550 }] },
  { level: 30, name: 'source_core_partition', wave: 2, segment: 1, title: '核心分流', subtitle: '错位面粉桶 · 拖住召唤杂兵，保留绕开轰炸的路线', itemId: 'barrel_flour', points: [{ x: 500, y: 260 }, { x: 780, y: 460 }] },
  { level: 30, name: 'source_core_finish', wave: 4, segment: 2, title: '终局火线', subtitle: '内圈油桶接入两翼 · 先清召唤群，再集中火力终结母体', itemId: 'barrel_oil', points: [{ x: 510, y: 360 }, { x: 770, y: 360 }] },
];

export const LATE_CAMPAIGN_MOMENTS: readonly ScriptedMomentDef[] = TACTICAL_MOMENT_PLANS.map(plan => ({
  id: `level_${plan.level}_${plan.name}`,
  levelId: `level_${plan.level}`,
  trigger: { kind: 'segmentStart', wave: plan.wave, segment: plan.segment },
  announce: {
    title: plan.title,
    subtitle: `${plan.subtitle} · 近身点不投放`,
    accent: plan.itemId === 'barrel_oil' ? 0xff8a4c : 0x8fd3ff,
  },
  actions: [{ kind: 'props', itemId: plan.itemId, points: plan.points, minPlayerDistance: 180 }],
}));
