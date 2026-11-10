import { readFileSync } from 'node:fs';
import { createSourceFile, ScriptTarget } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { LATE_CAMPAIGN_MOMENTS } from '../src/config/lateCampaignMoments';
import { sceneMethod } from './helpers/scene-method';

const source = createSourceFile('HUDScene.ts', readFileSync(new URL('../src/scenes/HUDScene.ts', import.meta.url), 'utf8'), ScriptTarget.Latest, true);

function display(positionX: number, positionY: number, style: any = {}) {
  return {
    x: positionX, y: positionY, width: 0, height: 0, originX: 0.5, originY: 0.5, text: '', style,
    setText(text: string) {
      this.text = text;
      const fontSize = Number.parseFloat(style.fontSize ?? '18');
      const measuredWidth = [...text].length * fontSize;
      const wrapWidth = style.wordWrap?.width ?? Math.max(1, measuredWidth);
      this.width = Math.min(measuredWidth, wrapWidth);
      this.height = Math.max(1, Math.ceil(measuredWidth / wrapWidth)) * (fontSize + 4);
      return this;
    },
    setOrigin(horizontal: number, vertical = horizontal) { this.originX = horizontal; this.originY = vertical; return this; },
    setSize(width: number, height: number) { this.width = width; this.height = height; return this; },
    setColor() { return this; }, setStroke() { return this; }, setStrokeStyle() { return this; },
    setAlpha() { return this; }, setScale() { return this; },
  };
}

function setup() {
  const subject: any = {
    add: {
      text: (positionX: number, positionY: number, text: string, style: any) => display(positionX, positionY, style).setText(text),
      rectangle: (positionX: number, positionY: number, width: number, height: number) => display(positionX, positionY).setSize(width, height),
      container: (positionX: number, positionY: number) => display(positionX, positionY),
    },
    tweens: { killTweensOf: vi.fn(), add: vi.fn(() => ({ pause: vi.fn() })) },
    gameScene: { getPauseReason: () => null },
  };
  sceneMethod('createAnnouncement', { GAME_WIDTH: 1280, UI_FONT_FAMILY: 'ui-font' }, source).call(subject);
  const show = sceneMethod('showWaveAnnouncement', {}, source).bind(subject);
  return { subject, show };
}

describe('战术时刻播报可读性', () => {
  it.each(LATE_CAMPAIGN_MOMENTS)('$id 保持18px副标题，换行后仍落在背景内', moment => {
    const { subject, show } = setup();
    show(moment.announce);
    const subtitle = subject.announcementSubtitle;
    const background = subject.announcementBg;
    expect(subtitle.style.fontSize).toBe('18px');
    expect(subtitle.style.wordWrap).toEqual({ width: 382, useAdvancedWrap: true });
    expect(subtitle.originY).toBe(0);
    expect(subtitle.width).toBeLessThan(background.width);
    expect(subtitle.y + subtitle.height).toBeLessThanOrEqual(background.y + background.height / 2 - 12);
    expect(subject.announcementTitle.y - subject.announcementTitle.height / 2).toBeGreaterThanOrEqual(background.y - background.height / 2 + 10);
    expect(subtitle.y).toBeGreaterThanOrEqual(subject.announcementTitle.y + subject.announcementTitle.height / 2 + 12);
  });

  it('长播报结束后短播报恢复默认高度，不残留放大的背景', () => {
    const { subject, show } = setup();
    show({ title: '长提示', subtitle: '长'.repeat(80), accent: 0xff8a4c });
    expect(subject.announcementBg.height).toBeGreaterThan(108);
    show({ title: '短提示', subtitle: '换位', accent: 0xff8a4c });
    expect(subject.announcementBg.height).toBe(108);
    expect(subject.announcementBg.y - subject.announcementBg.height / 2).toBeLessThanOrEqual(72);
  });
});
