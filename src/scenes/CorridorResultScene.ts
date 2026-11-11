import Phaser from 'phaser';
import { CORRIDOR_MAX_ALLIES, CORRIDOR_PRESETS, CORRIDOR_VERSION } from '../config/corridor';
import { CORRIDOR_ALLY_ROLES } from '../config/corridorBuilds';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { SCENES } from '../constants';
import { configureHighResolutionScene } from '../systems/DisplayManager';
import { SoundManager } from '../systems/SoundManager';
import { formatCorridorTime, getCorridorBossGoal, type CorridorRecord, type CorridorRun } from '../systems/CorridorRules';
import type { GameScene } from './GameScene';
import { createDebriefLayout } from '../ui/debrief';

export interface CorridorResultData {
  run: CorridorRun;
  totalScore: number;
  newRecord: boolean;
  best: CorridorRecord | null;
  canContinue?: boolean;
  weapons?: WeaponId[];
  enhancements?: string[];
}

/** 通道模式结算页。得分制:漏怪(breached)与阵亡(dead)同权重记分。 */
export class CorridorResultScene extends Phaser.Scene {
  private result!: CorridorResultData;
  private leaving = false;

  constructor() { super(SCENES.corridorResult); }
  init(data: CorridorResultData): void { this.result = data; this.leaving = false; }

  create(): void {
    configureHighResolutionScene(this);
    SoundManager.setMusic('menu');
    SoundManager.pauseMusic(false);
    const { run, totalScore, newRecord, best } = this.result;
    const completed = run.phase === 'checkpoint' && this.result.canContinue;
    createDebriefLayout(this, {
      accent: completed ? 0x8fe8ff : 0xd9574e,
      eyebrow: 'CORRIDOR  //  AFTER ACTION REPORT',
      title: completed ? '三轮突破' : run.phase === 'dead' ? '小队阵亡' : '通道失守',
      meta: `通道模式 · ${CORRIDOR_PRESETS[run.presetId].name} · 第 ${run.round + 1} 轮`,
      metaSub: !run.recordEligible ? '调试战局 · 不记录成绩' : newRecord ? '新的个人纪录' : best ? `个人最佳 ${best.score} 分` : '按局记分,好分不回退',
      watermark: 'CORRIDOR',
      cards: [
        { label: '本局总分', tag: 'SCORE', value: String(totalScore), highlight: true },
        { label: '存活时间', tag: 'TIME', value: formatCorridorTime(run.elapsedMs) },
        { label: '击败首领', tag: 'BOSSES', value: `${run.bossesDefeated} / ${getCorridorBossGoal(run)}` },
        { label: '叫上的队友', tag: 'ALLIES', value: `${run.alliesSummoned} / ${CORRIDOR_MAX_ALLIES}` },
        { label: '击败精英', tag: 'ELITES', value: String(run.elitesDefeated) },
        { label: '击杀与存活', tag: 'COMBAT', value: String(Math.max(0, totalScore - run.cardScore)), detail: '每存活 1 秒 +2' },
        { label: '军械收集', tag: 'ARSENAL', value: `${this.result.weapons?.length ?? 0} / 6` },
        { label: '武器强化', tag: 'AUGMENTS', value: String(this.result.enhancements?.length ?? 0) },
      ],
      footerRows: [
        { label: '队伍', value: run.allyRoles.length ? run.allyRoles.map(role => CORRIDOR_ALLY_ROLES[role].name).join(' · ') : '独自守住防线' },
        { label: '军械', value: this.result.weapons?.map(id => WEAPONS[id].name).join(' · ') ?? '下一局试着抢下上路武器补给' },
        { label: '纪录', value: completed ? `${run.recordEligible ? '成绩已记录。' : '调试战局不记成绩。'}结束本局可换一种打法；继续挑战保留构筑、队伍与累计分数。` : `按配置版本 ${CORRIDOR_VERSION} 与预设独立记录，漏怪与阵亡都记分。` },
      ],
      buttons: [
        { label: completed ? '结束本局' : '同预设再来一局', shortcut: 'ENTER', primary: true, onSelect: () => this.leave(completed ? 'preset' : 'retry') },
        { label: completed ? '带队继续挑战' : '更换预设', shortcut: completed ? 'C' : undefined, primary: false, onSelect: () => this.leave(completed ? 'continue' : 'preset') },
        { label: '返回主页', shortcut: 'ESC', primary: false, onSelect: () => this.leave('menu') },
      ],
      hint: '先备齐军械，再用关卡同款强化叠出打法。优先击杀精英，拿护盾和提前到来的补给。',
    });
    this.input.keyboard?.once('keydown-ENTER', () => this.leave(completed ? 'preset' : 'retry'));
    if (completed) this.input.keyboard?.once('keydown-C', () => this.leave('continue'));
    this.input.keyboard?.once('keydown-ESC', () => this.leave('menu'));
  }

  private leave(destination: 'retry' | 'preset' | 'menu' | 'continue'): void {
    if (this.leaving) return;
    if (destination === 'continue') {
      if (!this.result.canContinue || !this.scene.isSleeping(SCENES.game)) return;
      const game = this.scene.get(SCENES.game) as GameScene;
      if (!game.continueCorridorChallenge()) return;
      this.leaving = true;
      SoundManager.play('uiConfirm');
      this.scene.stop();
      return;
    }
    this.leaving = true;
    SoundManager.play('uiConfirm');
    if (this.scene.isSleeping(SCENES.game) || this.scene.isActive(SCENES.game)) this.scene.stop(SCENES.game);
    if (this.scene.isSleeping(SCENES.hud) || this.scene.isActive(SCENES.hud)) this.scene.stop(SCENES.hud);
    if (destination === 'retry') this.scene.start(SCENES.game, { mode: 'corridor', corridorPresetId: this.result.run.presetId });
    else if (destination === 'preset') this.scene.start(SCENES.corridorPreparation, { presetId: this.result.run.presetId });
    else this.scene.start(SCENES.mainMenu);
  }
}
