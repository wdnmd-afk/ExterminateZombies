import Phaser from "phaser";
import { LEVELS } from "../config/levels";
import { CAMPAIGN_PAGE_SIZE, campaignPageForIndex, campaignPageRange } from "../ui/campaignPagination";
import { GAME_HEIGHT, GAME_WIDTH, SCENES } from "../constants";
import { SAVE_KEYS, SaveManager } from "../systems/SaveManager";
import { configureHighResolutionScene } from "../systems/DisplayManager";
import { SoundManager } from "../systems/SoundManager";
import type { GameMode } from "../systems/GameState";
import { UI_FONT_FAMILY } from "../ui/fonts";
import { createActionButton, type ActionButtonRefs } from "../ui/components";
import {
  activateDeveloperCheat,
  appendDeveloperCheatInput,
  matchesDeveloperCheatCode,
} from "../systems/DeveloperCheats";

interface LevelRowRefs {
  container: Phaser.GameObjects.Container;
  box: Phaser.GameObjects.Rectangle;
  marker: Phaser.GameObjects.Rectangle;
  index: Phaser.GameObjects.Text;
  title: Phaser.GameObjects.Text;
  meta: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text;
  unlocked: boolean;
}

export class MainMenuScene extends Phaser.Scene {
  private selectedLevelId = LEVELS[0]?.id ?? "level_1";
  private levelRows = new Map<string, LevelRowRefs>();
  private levelPage = 0;
  private levelPageText!: Phaser.GameObjects.Text;
  private compactStartLabel = false;
  private requestedLevelId: string | null = null;
  private developerCheatBuffer = "";
  private showDeveloperCheatConfirmation = false;

  private missionNumberText!: Phaser.GameObjects.Text;
  private missionNameText!: Phaser.GameObjects.Text;
  private startButtonText!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.mainMenu);
  }

  init(data?: {
    developerCheatActivated?: boolean;
    selectedLevelId?: string;
  }): void {
    this.developerCheatBuffer = "";
    this.showDeveloperCheatConfirmation = Boolean(
      data?.developerCheatActivated,
    );
    this.requestedLevelId = data?.selectedLevelId ?? null;
  }

  create(): void {
    configureHighResolutionScene(this);
    SoundManager.setMusic("menu");
    SoundManager.pauseMusic(false);
    const firstLevelId = LEVELS[0]?.id ?? "level_1";
    const savedUnlocked = SaveManager.load<unknown>(SAVE_KEYS.unlockedLevels, [
      firstLevelId,
    ]);
    const knownLevelIds = new Set(LEVELS.map((level) => level.id));
    const unlockedIds = Array.isArray(savedUnlocked)
      ? savedUnlocked.filter(
          (value): value is string =>
            typeof value === "string" && knownLevelIds.has(value),
        )
      : [firstLevelId];
    const unlocked = new Set(unlockedIds);
    unlocked.add(firstLevelId);

    const orderedUnlocked = LEVELS.map((level) => level.id).filter((id) =>
      unlocked.has(id),
    );
    const bestWave = SaveManager.load<number>(SAVE_KEYS.endlessBestWave, 0);
    const savedLevel = SaveManager.load<string>(SAVE_KEYS.lastCampaignLevel, orderedUnlocked[orderedUnlocked.length - 1] ?? firstLevelId);
    this.selectedLevelId =
      this.requestedLevelId && unlocked.has(this.requestedLevelId)
        ? this.requestedLevelId
        : unlocked.has(savedLevel) ? savedLevel : (orderedUnlocked[orderedUnlocked.length - 1] ?? firstLevelId);
    this.levelRows.clear();
    this.levelPage = campaignPageForIndex(LEVELS.findIndex((level) => level.id === this.selectedLevelId));

    const canResume = this.canResumeRun();
    this.compactStartLabel = canResume;

    this.createBackdrop();
    const heroSections = this.createHero(unlocked.size, bestWave);
    const levelList = this.createLevelList(unlocked);
    const missionPanel = this.createMissionPanel(canResume);
    const footer = this.createFooter(canResume);

    this.refreshLevelSelection();
    this.playEntrance(heroSections.copy, 40, 18);
    this.playEntrance(heroSections.badge, 130, -12);
    this.playEntrance(levelList, 190, 16);
    this.playEntrance(missionPanel, 260, 16);
    this.playEntrance(footer, 340, 8);

    if (this.showDeveloperCheatConfirmation) {
      this.createDeveloperCheatConfirmation();
      this.showDeveloperCheatConfirmation = false;
    }

    this.input.keyboard?.once("keydown-ONE", this.startSelectedLevel, this);
    this.input.keyboard?.once("keydown-TWO", this.startEndlessMode, this);
    this.input.keyboard?.once("keydown-SIX", this.startFrenzyMode, this);
    this.input.keyboard?.once("keydown-SEVEN", this.startCorridorMode, this);
    this.input.keyboard?.once("keydown-THREE", this.openWeaponLibrary, this);
    this.input.keyboard?.once("keydown-FOUR", this.openMonsterLibrary, this);
    this.input.keyboard?.once("keydown-FIVE", this.openSettings, this);
    if (import.meta.env.DEV) {
      this.input.keyboard?.on("keydown", this.handleDeveloperCheatInput, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.input.keyboard?.off(
          "keydown",
          this.handleDeveloperCheatInput,
          this,
        );
      });
    }
    // ESC 在战斗里是打开菜单，在主页就是回到战斗，两端保持同一个键。
    if (canResume) {
      this.input.keyboard?.once("keydown-ESC", this.resumeSuspendedRun, this);
    }
  }

  /** 战斗场景处于 sleeping 说明有一局被挂起，可以原样接回。 */
  private canResumeRun(): boolean {
    return this.scene.isSleeping(SCENES.game);
  }

  private createBackdrop(): void {
    this.add.rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
      0x101014,
    );

    const grid = this.add.graphics();
    grid.lineStyle(1, 0xf4eedd, 0.035);
    for (let x = 0; x <= GAME_WIDTH; x += 48) {
      grid.lineBetween(x, 0, x, GAME_HEIGHT);
    }
    for (let y = 0; y <= GAME_HEIGHT; y += 48) {
      grid.lineBetween(0, y, GAME_WIDTH, y);
    }

    // 右上黄色切面承担唯一主视觉锚点，同时为任务编号提供稳定高对比背景。
    const posterPlane = this.add.graphics();
    posterPlane.fillStyle(0xfbc02d, 1);
    posterPlane.fillTriangle(862, 0, GAME_WIDTH, 0, GAME_WIDTH, 286);
    posterPlane.lineStyle(11, 0x0f0e13, 0.11);
    for (let offset = 0; offset < 260; offset += 34) {
      posterPlane.lineBetween(1080 + offset, 0, GAME_WIDTH, 200 - offset);
    }

    this.add.rectangle(
      GAME_WIDTH / 2,
      252,
      GAME_WIDTH - 128,
      2,
      0xf4eedd,
      0.16,
    );
    this.add.rectangle(108, 230, 88, 5, 0xd32f2f).setOrigin(0, 0.5);
    this.add
      .text(GAME_WIDTH - 20, GAME_HEIGHT / 2, "OUTBREAK", {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "18px",
        color: "#f4eedd",
        letterSpacing: 5,
      })
      .setOrigin(0.5)
      .setRotation(Math.PI / 2)
      .setAlpha(0.22);
  }

  private createHero(
    unlockedCount: number,
    bestWave: number,
  ): {
    copy: Phaser.GameObjects.Container;
    badge: Phaser.GameObjects.Container;
  } {
    const kicker = this.add.text(
      70,
      42,
      "FIELD REPORT  //  SURVIVAL PROTOCOL",
      {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "15px",
        color: "#fbc02d",
        letterSpacing: 2,
      },
    );
    const title = this.add.text(68, 68, "消灭僵尸", {
      fontFamily: UI_FONT_FAMILY,
      fontStyle: "bold",
      fontSize: "76px",
      color: "#f4eedd",
      stroke: "#0f0e13",
      strokeThickness: 5,
    });
    const englishTitle = this.add.text(72, 154, "EXTERMINATE ZOMBIES", {
      fontFamily: UI_FONT_FAMILY,
      fontSize: "24px",
      color: "#d32f2f",
      letterSpacing: 6,
    });
    const tagline = this.add.text(72, 198, "守住防线。利用环境。活到下一波。", {
      fontFamily: UI_FONT_FAMILY,
      fontSize: "18px",
      color: "#bdb8af",
      letterSpacing: 1,
    });
    const copy = this.add.container(0, 0, [
      kicker,
      title,
      englishTitle,
      tagline,
    ]);

    const badgeCircle = this.add.circle(1094, 104, 78, 0xf4eedd);
    badgeCircle.setStrokeStyle(6, 0x0f0e13, 0.95);
    const badgeLabel = this.add
      .text(1094, 46, "ACTIVE SECTOR", {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "11px",
        color: "#0f0e13",
        letterSpacing: 1,
      })
      .setOrigin(0.5);
    this.missionNumberText = this.add
      .text(1094, 103, "01", {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "88px",
        color: "#0f0e13",
      })
      .setOrigin(0.5);
    const progressText = this.add
      .text(
        1216,
        174,
        [
          `解锁 ${Math.min(unlockedCount, LEVELS.length)}/${LEVELS.length}`,
          `纪录 W${bestWave}`,
        ].join("\n"),
        {
          fontFamily: UI_FONT_FAMILY,
          fontSize: "14px",
          color: "#0f0e13",
          align: "center",
          lineSpacing: 4,
        },
      )
      .setOrigin(0.5);
    const badge = this.add.container(0, 0, [
      badgeCircle,
      badgeLabel,
      this.missionNumberText,
      progressText,
    ]);

    return { copy, badge };
  }

  private createLevelList(unlocked: Set<string>): Phaser.GameObjects.Container {
    const objects: Phaser.GameObjects.GameObject[] = [];
    const startX = 64;
    const listWidth = 664;
    const columnGap = 20;
    const rowWidth = (listWidth - columnGap) / 2;
    const rowHeight = 52;
    const firstRowY = 340;
    const listBottomY = 564;
    const rowsPerColumn = CAMPAIGN_PAGE_SIZE / 2;
    const rowPitch =
      rowsPerColumn > 1
        ? Math.min(62, (listBottomY - firstRowY) / (rowsPerColumn - 1))
        : 62;

    const heading = this.add.text(startX, 278, "选择作战区域", {
      fontFamily: UI_FONT_FAMILY,
      fontSize: "28px",
      color: "#f4eedd",
      letterSpacing: 1,
    });
    const counter = this.add
      .text(startX + listWidth, 286, `${LEVELS.length} 个任务区域`, {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "14px",
        color: "#77747b",
      })
      .setOrigin(1, 0);
    objects.push(heading, counter);

    LEVELS.forEach((level, levelIndex) => {
      // 先填满左列再排右列,序号在视觉上仍然自上而下连续。
      const pageIndex = levelIndex % CAMPAIGN_PAGE_SIZE;
      const column = Math.floor(pageIndex / rowsPerColumn);
      const row = pageIndex % rowsPerColumn;
      const y = firstRowY + row * rowPitch;
      const isUnlocked = unlocked.has(level.id);
      const baseX = startX + column * (rowWidth + columnGap) + rowWidth / 2;

      const box = this.add.rectangle(0, 0, rowWidth, rowHeight, 0x19191f);
      const marker = this.add
        .rectangle(-rowWidth / 2, 0, 6, rowHeight, 0xfbc02d)
        .setOrigin(0, 0.5);
      const index = this.add
        .text(-rowWidth / 2 + 18, 0, String(levelIndex + 1).padStart(2, "0"), {
          fontFamily: UI_FONT_FAMILY,
          fontSize: "23px",
          color: "#f4eedd",
        })
        .setOrigin(0, 0.5);
      const title = this.add
        .text(-rowWidth / 2 + 60, -8, level.name.replace(/^第\d+关:/, ""), {
          fontFamily: UI_FONT_FAMILY,
          fontStyle: "bold",
          fontSize: "17px",
          color: "#f4eedd",
        })
        .setOrigin(0, 0.5);
      const meta = this.add
        .text(
          -rowWidth / 2 + 60,
          13,
          `第${Math.ceil((levelIndex + 1) / 5)}章 · ${level.waves.length} 阶段${level.boss ? " · BOSS" : ""}`,
          {
            fontFamily: UI_FONT_FAMILY,
            fontSize: "11px",
            color: "#8e8b92",
          },
        )
        .setOrigin(0, 0.5);
      const status = this.add
        .text(rowWidth / 2 - 16, 0, "", {
          fontFamily: UI_FONT_FAMILY,
          fontSize: "12px",
          color: "#fbc02d",
        })
        .setOrigin(1, 0.5);

      const rowContainer = this.add.container(baseX, y, [
        box,
        marker,
        index,
        title,
        meta,
        status,
      ]);
      const refs: LevelRowRefs = {
        container: rowContainer,
        box,
        marker,
        index,
        title,
        meta,
        status,
        unlocked: isUnlocked,
      };
      this.levelRows.set(level.id, refs);
      objects.push(rowContainer);

      if (isUnlocked) {
        box
          .setInteractive({ useHandCursor: true })
          .on("pointerover", () => {
            if (level.id === this.selectedLevelId) return;
            box.fillColor = 0x25252d;
            marker.setAlpha(0.55);
            this.tweens.add({
              targets: rowContainer,
              x: baseX + 4,
              duration: 90,
              ease: "Cubic.Out",
            });
          })
          .on("pointerout", () => {
            this.tweens.add({
              targets: rowContainer,
              x: baseX,
              duration: 90,
              ease: "Cubic.Out",
            });
            this.paintLevelRow(level.id);
          })
          .on("pointerup", () => {
            this.selectedLevelId = level.id;
            this.refreshLevelSelection();
          });
      }
    });

    this.levelPageText = this.add.text(startX + listWidth / 2, 610, "", {
      fontFamily: UI_FONT_FAMILY, fontSize: "14px", color: "#f4eedd",
    }).setOrigin(0.5);
    objects.push(this.levelPageText);
    for (const direction of [-1, 1]) {
      const button = this.add.text(direction < 0 ? startX : startX + listWidth, 610,
        direction < 0 ? "‹ 上一页" : "下一页 ›", {
          fontFamily: UI_FONT_FAMILY, fontSize: "16px", color: "#fbc02d",
          padding: { top: 8, bottom: 8 },
        }).setOrigin(direction < 0 ? 0 : 1, 0.5).setInteractive({ useHandCursor: true });
      button.on("pointerup", () => {
        this.levelPage = campaignPageRange(this.levelPage + direction, LEVELS.length).page;
        this.refreshLevelPage();
      });
      objects.push(button);
    }
    this.refreshLevelPage();
    return this.add.container(0, 0, objects);
  }

  private refreshLevelPage(): void {
    const range = campaignPageRange(this.levelPage, LEVELS.length);
    this.levelPageText.setText(`${range.start + 1}—${range.end}  /  ${LEVELS.length}  ·  ${range.page + 1}/${range.pages}`);
    LEVELS.forEach((level, index) => {
      const refs = this.levelRows.get(level.id);
      if (!refs) return;
      const visible = index >= range.start && index < range.end;
      refs.container.setVisible(visible);
      if (visible && refs.unlocked) refs.box.setInteractive({ useHandCursor: true });
      else refs.box.disableInteractive();
    });
  }

  private createMissionPanel(canResume: boolean): Phaser.GameObjects.Container {
    const objects: Phaser.GameObjects.GameObject[] = [];
    const panelLeft = 814;
    const panelWidth = 398;
    const columnGap = 14;
    const cellWidth = (panelWidth - columnGap) / 2;
    const leftX = panelLeft + cellWidth / 2;
    const rightX = panelLeft + panelWidth - cellWidth / 2;
    const primaryY = 392;
    const primaryHeight = 64;
    const cellHeight = 40;
    const rowGap = cellHeight + 8;
    const gridTop = primaryY + primaryHeight / 2 + 8 + cellHeight / 2;
    const divider = this.add.rectangle(772, 448, 2, 336, 0xf4eedd, 0.12);
    const eyebrow = this.add.text(panelLeft, 280, "MISSION BRIEF", {
      fontFamily: UI_FONT_FAMILY,
      fontSize: "14px",
      color: "#fbc02d",
      letterSpacing: 2,
    });
    this.missionNameText = this.add.text(panelLeft, 310, "", {
      fontFamily: UI_FONT_FAMILY,
      fontStyle: "bold",
      fontSize: "30px",
      color: "#f4eedd",
    });
    objects.push(divider, eyebrow, this.missionNameText);

    if (canResume) {
      const resume = this.createActionButton(
        leftX,
        primaryY,
        cellWidth,
        primaryHeight,
        "继续游戏",
        true,
        this.resumeSuspendedRun,
      );
      const primary = this.createActionButton(
        rightX,
        primaryY,
        cellWidth,
        primaryHeight,
        "进入整备  →",
        true,
        this.startSelectedLevel,
      );
      this.startButtonText = primary.label;
      objects.push(...resume.objects, ...primary.objects);
    } else {
      const primary = this.createActionButton(
        panelLeft + panelWidth / 2,
        primaryY,
        panelWidth,
        primaryHeight,
        "进入战前整备  →",
        true,
        this.startSelectedLevel,
      );
      this.startButtonText = primary.label;
      objects.push(...primary.objects);
    }

    const grid: Array<[string, () => void, number, number]> = [
      ["无尽模式", this.startEndlessMode, leftX, gridTop],
      ["狂潮挑战", this.startFrenzyMode, rightX, gridTop],
      ["通道挑战", this.startCorridorMode, leftX, gridTop + rowGap],
      ["武器库", this.openWeaponLibrary, rightX, gridTop + rowGap],
      ["怪物图鉴", this.openMonsterLibrary, leftX, gridTop + rowGap * 2],
      ["设置", this.openSettings, rightX, gridTop + rowGap * 2],
      ["制作与许可", this.openCredits, leftX, gridTop + rowGap * 3],
    ];

    for (const [text, handler, x, y] of grid) {
      const button = this.createActionButton(
        x,
        y,
        cellWidth,
        cellHeight,
        text,
        false,
        handler,
        "20px",
      );
      objects.push(...button.objects);
    }

    return this.add.container(0, 0, objects);
  }

  private createFooter(canResume: boolean): Phaser.GameObjects.Container {
    const rule = this.add.rectangle(
      GAME_WIDTH / 2,
      628,
      GAME_WIDTH - 128,
      2,
      0xf4eedd,
      0.12,
    );
    const archiveStatus = this.add.text(
      64,
      651,
      canResume
        ? "战局已挂起  按 ESC 或点击「继续游戏」回到战场"
        : `${SaveManager.getStorageStatus() === 'indexeddb' ? '本地进度已保存' : '本地备用存档'} · 已开放 ${SaveManager.load<string[]>(SAVE_KEYS.unlockedLevels, ['level_1']).length || 1}/${LEVELS.length} 关`,
      {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "14px",
        color: canResume ? "#fbc02d" : "#9e9aa1",
      },
    );
    const modules = this.add
      .text(
        GAME_WIDTH - 64,
        651,
        "关卡  /  无尽  /  狂潮  /  通道  /  武器库  /  图鉴  /  设置",
        {
          fontFamily: UI_FONT_FAMILY,
          fontSize: "14px",
          color: "#fbc02d",
        },
      )
      .setOrigin(1, 0);
    const build = this.add
      .text(GAME_WIDTH - 64, 684, "WEB BUILD  //  v0.1.0", {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "11px",
        color: "#4f4d54",
        letterSpacing: 1,
      })
      .setOrigin(1, 0);

    return this.add.container(0, 0, [rule, archiveStatus, modules, build]);
  }

  private createActionButton(
    x: number,
    y: number,
    width: number,
    height: number,
    text: string,
    primary: boolean,
    onClick: () => void,
    fontSize?: string,
  ): ActionButtonRefs {
    const refs = createActionButton(this, {
      x,
      y,
      width,
      height,
      label: text,
      primary,
      fontSize,
      onSelect: () => onClick.call(this),
    });
    return refs;
  }

  private refreshLevelSelection(): void {
    for (const level of LEVELS) {
      this.paintLevelRow(level.id);
    }

    const selectedIndex = LEVELS.findIndex(
      (level) => level.id === this.selectedLevelId,
    );
    const selectedLevel =
      selectedIndex >= 0 ? LEVELS[selectedIndex] : LEVELS[0];
    if (!selectedLevel) return;

    this.missionNumberText.setText(String(selectedIndex + 1).padStart(2, "0"));
    this.missionNameText.setText(selectedLevel.name);
    // 短按钮塞不下关卡名，但关卡名已经在上方的任务简报标题里，信息不会丢。
    this.startButtonText.setText(
      this.compactStartLabel ? "进入整备" : "进入战前整备",
    );

    this.tweens.killTweensOf(this.missionNumberText);
    this.missionNumberText.setScale(0.9);
    this.tweens.add({
      targets: this.missionNumberText,
      scale: 1,
      duration: 180,
      ease: "Back.Out",
    });
  }

  private paintLevelRow(levelId: string): void {
    const refs = this.levelRows.get(levelId);
    if (!refs) return;

    if (!refs.unlocked) {
      refs.box.fillColor = 0x17171c;
      refs.marker.setAlpha(0.08);
      refs.index.setColor("#57555c");
      refs.title.setColor("#6d6a72");
      refs.meta.setColor("#56545a");
      refs.status.setText("LOCKED").setColor("#6d6a72");
      return;
    }

    const selected = levelId === this.selectedLevelId;
    refs.box.fillColor = selected ? 0xfbc02d : 0x19191f;
    refs.marker.setAlpha(selected ? 1 : 0);
    refs.index.setColor(selected ? "#0f0e13" : "#f4eedd");
    refs.title.setColor(selected ? "#0f0e13" : "#f4eedd");
    refs.meta.setColor(selected ? "#494128" : "#8e8b92");
    refs.status.setText(selected ? "SELECTED" : "READY");
    refs.status.setColor(selected ? "#0f0e13" : "#fbc02d");
  }

  private playEntrance(
    container: Phaser.GameObjects.Container,
    delay: number,
    offsetY: number,
  ): void {
    const targetY = container.y;
    container.setAlpha(0);
    container.y = targetY + offsetY;
    this.tweens.add({
      targets: container,
      alpha: 1,
      y: targetY,
      delay,
      duration: 380,
      ease: "Cubic.Out",
    });
  }

  /** 回到被挂起的战局。GameScene 的 WAKE 处理会唤醒 HUD 并解除冻结。 */
  private resumeSuspendedRun(): void {
    if (!this.canResumeRun()) return;
    SoundManager.play("uiConfirm");
    this.scene.wake(SCENES.game);
    this.scene.stop();
  }

  /**
   * 新行动先进入战前整备。挂起战局此时继续保留，只有整备页确认开战后才由新局替换。
   */
  private launchRun(mode: GameMode, levelId: string | null): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.preparation, { mode, levelId });
  }

  private startSelectedLevel(): void {
    this.launchRun("level", this.selectedLevelId);
  }

  private startEndlessMode(): void {
    this.launchRun("endless", null);
  }

  private startFrenzyMode(): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.frenzyPreparation);
  }

  private startCorridorMode(): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.corridorPreparation);
  }

  private openWeaponLibrary(): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.weaponLibrary);
  }

  private openMonsterLibrary(): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.monsterLibrary);
  }

  private openSettings(): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.settings);
  }

  private openCredits(): void {
    SoundManager.play("uiConfirm");
    this.scene.start(SCENES.credits);
  }

  private handleDeveloperCheatInput(event: KeyboardEvent): void {
    this.developerCheatBuffer = appendDeveloperCheatInput(
      this.developerCheatBuffer,
      event.key,
    );
    if (!matchesDeveloperCheatCode(this.developerCheatBuffer)) return;

    this.developerCheatBuffer = "";
    if (!activateDeveloperCheat()) return;
    SoundManager.play("uiConfirm");
    this.scene.restart({ developerCheatActivated: true });
  }

  private createDeveloperCheatConfirmation(): void {
    const box = this.add
      .rectangle(GAME_WIDTH / 2, 28, 520, 42, 0x0f0e13, 0.96)
      .setStrokeStyle(2, 0xfbc02d, 0.9)
      .setDepth(1000);
    const label = this.add
      .text(
        GAME_WIDTH / 2,
        28,
        "开发模式已启用  ·  全关卡 / 全武器 / 无限备用弹",
        {
          fontFamily: UI_FONT_FAMILY,
          fontSize: "16px",
          color: "#fbc02d",
        },
      )
      .setOrigin(0.5)
      .setDepth(1001);

    this.tweens.add({
      targets: [box, label],
      alpha: 0,
      delay: 2200,
      duration: 260,
      onComplete: () => {
        box.destroy();
        label.destroy();
      },
    });
  }
}
