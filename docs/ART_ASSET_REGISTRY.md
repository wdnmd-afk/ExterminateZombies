# 美术资源维护台账

> 最后核对：2026-09-28；基线 `1cd3a9b` 加本轮战术纹理接线工作区；历史来源核对基线为 `bc75e37`。
>
> 维护范围：外部原始素材、运行时派生素材、项目内程序化视觉、场景环境候选资源
>
> 状态依据：以基线的加载配置与消费链为准；逐文件尺寸、字节数、SHA-256 见 [`RUNTIME_ASSET_INVENTORY.csv`](RUNTIME_ASSET_INVENTORY.csv)，来源分类见 [`RUNTIME_ASSET_MANIFEST.md`](RUNTIME_ASSET_MANIFEST.md)。本轮补入两张战术资源，仅静态核对，浏览器显示待验。

## 1. 文档用途

本文件是项目美术资源的统一维护入口，用于回答：

1. 项目当前有哪些美术资源。
2. 每套资源用于什么内容、在什么位置使用。
3. 原始文件存放在哪里，从哪个网站下载。
4. 资源是否已经接入运行时，是否需要署名。
5. 处理后文件由哪个脚本生成，能否复现。
6. 哪些场景资源只是候选，尚未进入项目。

### 状态定义

| 状态 | 含义 |
| --- | --- |
| 已接入 | 当前运行时或正式资料页正在加载和使用 |
| 部分接入 | 同一资源包只有部分文件进入运行时 |
| 遗留预载 | 仍被加载并登记旧切帧，但当前实体 / 图鉴已无消费映射；仍须计入许可管理 |
| 已停用，未删除 | 原图或派生图仅保留归档；不计入当前运行时加载集合 |
| 已下载未接入 | 原始资源已在仓库归档，但当前代码未加载 |
| 仅作处理源 | 原始资源只被处理脚本读取以生成派生文件，运行时不加载原图；署名义务仍在 |
| 候选未下载 | 已核对来源、预览和授权，但尚未写入仓库 |
| 项目内生成 | 项目 AI 生成或程序绘制的来源类别；不等于 CC0，也不等于已授予独立对外许可证 |

## 2. 角色与感染体资源

| 资源类型 | 资源包 | 状态 | 用途 | 使用位置 | 本地路径 | 来源网站及页面 | 原始下载 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 玩家备选 | Ghostbyte Action/Horror TopDownCharacter 48x48 | 已下载未接入 | 历史玩家主体与持枪手臂候选；当前五名角色均使用项目 AI 生成精灵与立绘 | 当前无运行时使用位置 | `src/assets/downloaded/characters/ghostbyte-action-horror-topdown-48x48/` | [OpenGameArt](https://opengameart.org/content/ghostbyte-dev-actionhorror-topdowncharacter-48x48) | [原始 ZIP](https://opengameart.org/sites/default/files/ghostbyte_dev_horror-action_topdowncharacter_male.zip) | CC-BY 3.0；重新接入时必须恢复 Ghostbyte_dev 署名 |
| 玩家/感染体备选 | Top down shooter animated 64x64 | 已下载未接入 | `zombie.gif` / `zombie 2.gif` 曾生成 crawler / stalker 帧条；两者现用项目生成方向表，旧素材与帧条仅归档 | `process_zombie_assets.py` 仅保留历史处理能力，无当前运行时消费 | `src/assets/downloaded/characters/topdown-shooter-animated-64x64/` | [OpenGameArt](https://opengameart.org/content/top-down-shooter-animated) | [原始 ZIP](https://opengameart.org/sites/default/files/topdown.zip) | CC-BY 3.0；仓库保留 CornerLord 署名，重新接入时同步游戏 Credits |
| 玩家/人物 | Kenney Topdown Shooter | 已下载未接入 | 五名角色的**实机躯干已全部换成自生成精灵**（见下方「角色实机精灵」行），`*_stand.png` 不再作为运行时素材，改作 `inspect_character_candidates.py --calibrate` 的门控标定样本（在用素材必须被放行）。同包 `Vector/vector_characters.svg` 的 `hold` 姿态曾切出四张战前档案立绘，2026-08-23 起也已停用（见下方「战前档案立绘」两行）；同包 `*_gun.png` 曾派生持枪手层（见下一行，现已停用）；其余人物、僵尸、瓦片与对象仍为备选 | `process_character_assets.py` 历史入口与 `inspect_character_candidates.py` 离线标定；无当前运行时消费 | `src/assets/downloaded/characters/kenney-topdown-shooter/` | [OpenGameArt](https://opengameart.org/content/topdown-shooter) | [原始 ZIP](https://opengameart.org/sites/default/files/topdown-shooter.zip) | CC0 1.0 |
| 持枪手层 | Kenney Topdown Shooter 位图派生 | **已停用，未删除** | 从 `*_gun.png` 减去躯干层与 `weapon_gun.png` 抽出的前臂与拳头，曾叠在武器**之上**压住握把。2026-08-22 起五名角色全部改用自带握拳双手的自生成精灵，`CharacterDef.handTextureKey` 五人均为 `null`，`PreloadScene` 不再加载这四张图。`Player` 的手层机制与 `CHARACTER_HAND_TEXTURE_KEYS` 保留原样，将来若有角色需要手层，改一处配置即可恢复 | 当前无运行时使用位置（`Player` 仍支持该层） | `src/assets/processed/characters/hand-*.png` | 派生自上一行 Kenney 来源 | 由 `scripts/process_character_hand_layers.py` 生成 | CC0 1.0（继承 Kenney 原始许可） |
| 战前档案立绘（矢量占位） | Kenney Topdown Shooter 矢量派生 | **已停用，未删除** | 从矢量源切出的四张 `44 x 48` 单角色 SVG（鹰眼、堡垒、疾行者、破阵者），运行时按渲染倍率矢量栅格化。2026-08-23 四人换成 AI 立绘后 `PreloadScene` 不再加载，已不进包体。停用的根因不只是「有更好的了」：这批切片取的是同一素材包的**俯视**姿态，栅格化后仍是一个俯视的人，与守望者的全身侧身 25° 立绘并排看不像一套 | 当前无运行时使用位置 | `src/assets/processed/characters/portrait-{eagle-eye,bastion,runner,breacher}.svg` | 派生自上一行 Kenney 来源 | 由 `scripts/process_character_assets.py portraits` 生成 | CC0 1.0（继承 Kenney 原始许可） |
| 战前档案立绘 | 项目内 AI 生成（`gpt-image-2`） | **已接入五名角色** | 五张全身侧身 25° 立绘，统一按高 `480` 归一、四边留 `6px`（守望者 `5px`），在 `188 x 230` 展示区内高度一律内接为 `230`，宽度随体型变化：鹰眼 `191`→`91.5`、守望者 `228`→`109.2`、破阵者 `249`→`119.3`、疾行者 `295`→`141.4`、堡垒 `319`→`152.9`，可见洋红均为 0。守望者是母版（2026-08-18 直出，四人以它作 I2I 风格参考），2026-08-23 补齐其余四人。全部经 `inspect_character_candidates.py --kind portrait` 的留边/键控底/连通域量化门控放行，被拦下的废版与三次措辞修订见 `docs/execution/2026-08-23-remaining-heroes-portraits.md` | `PreloadScene`、`PreparationScene` | `src/assets/processed/characters/portrait-{watcher,eagle-eye,bastion,runner,breacher}.png`，归档源见 `src/assets/generated/characters/SOURCE.md` | 项目内生成 | 守望者 `portrait-downsample watcher`；其余四人 `generate_character_assets.mjs --kind portrait` 生成、`process_character_assets.py portrait <id>` 处理 | 项目内生成资产（`gpt-image-2`，提示词已排除现实徽标与版权角色特征） |
| 角色实机精灵 | 项目内 AI 生成 | 已接入五名角色 | 五名角色的关卡内实机躯干，`48 x 48` 正俯视朝右、自带握拳双手，不叠持枪手层，主体统一 `40px` 高。2026-08-21 守望者重做（旧图是斜视图，能看到脸、腿与整只靴子，按瞄准角旋转时读作「躺平的身体在打转」）；2026-08-22 补齐其余四人；2026-08-23 破阵者由 v02 换 v04——v02 五项量化判据全过并已落地，但实景复核发现画面里没有压住握把的拳头（几何拳心判据量的是「前缘窄带质心」而不是「那里有没有手」，因此照样读作对齐），实机放大看枪与身体之间有可见缝隙。全部经 `inspect_character_candidates.py` 的机位/体型/**朝向**/拳心量化门控放行，并已在游戏内四向旋转实景验收；被拦下的废版见 `docs/execution/2026-08-22-remaining-heroes-gameplay-sprites.md` 与 `2026-08-23-remaining-heroes-portraits.md` | `PreloadScene`、`GameAssetManager`、`Player` | `src/assets/processed/characters/sprite-{watcher,eagle-eye,bastion,runner,breacher}.png` | 项目内生成，原图与生成环境见 `src/assets/generated/characters/SOURCE.md` | 由 `scripts/generate_character_assets.mjs` 生成、`scripts/process_character_assets.py sprite <id>` 处理 | 项目内生成资产（`gpt-image-2`，提示词已排除现实徽标与版权角色特征） |
| 基础感染体 | Zombie RPG sprites | 遗留预载 | `1/2/3/4/6ZombieSpriteSheet.png` 仍加载并登记旧切帧；含 tank 在内的 14 类普通感染体实际视觉均已换成项目生成图 | `PreloadScene`、`zombieVisuals.ts` 旧布局；当前 `ZOMBIE_VISUALS` / 图鉴不再使用原表 | `src/assets/downloaded/zombies/zombie-rpg-sprites/` | [OpenGameArt](https://opengameart.org/content/zombie-rpg-sprites) | [原始 ZIP](https://opengameart.org/sites/default/files/Zombies.zip) | CC0 1.0 |
| 基础感染体（项目生成） | Walker 自生成方向表与图鉴立绘 | 已接入 | `walker` 的四方向 `4096×4096` 移动表与 `1024×1024` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Walker_*.png`；产物 `src/assets/processed/zombies/walker-directional-custom.png`、`walker-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.1 生成 | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Runner 自生成方向表与图鉴立绘 | 已接入 | `runner` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Runner_*.png`；产物 `src/assets/processed/zombies/runner-directional-custom.png`、`runner-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.2 生成，流程见 `docs/execution/2026-08-20-runner-art-resource-rework.md` | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Lurker 自生成方向表与图鉴立绘 | 已接入 | `lurker` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Lurker_*.png`；产物 `src/assets/processed/zombies/lurker-directional-custom.png`、`lurker-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.5 生成，流程见 `docs/execution/2026-08-20-lurker-art-resource-rework.md` | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Bomber 自生成方向表与图鉴立绘 | 已接入 | `bomber` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Bomber_*.png`；产物 `src/assets/processed/zombies/bomber-directional-custom.png`、`bomber-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.4 生成，流程见 `docs/execution/2026-08-20-bomber-art-resource-rework.md` | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Drifter 自生成方向表与图鉴立绘 | 已接入 | `drifter` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Drifter_*.png`；产物 `src/assets/processed/zombies/drifter-directional-custom.png`、`drifter-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.6 生成，流程见 `docs/execution/2026-08-20-drifter-art-resource-rework.md` | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Feral 自生成方向表与图鉴立绘 | 已接入 | `feral` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Feral_*.png`；产物 `src/assets/processed/zombies/feral-directional-custom.png`、`feral-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.7 生成，流程见 `docs/execution/2026-08-20-feral-art-resource-rework.md` | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Bloodied 自生成方向表与图鉴立绘 | 已接入 | `bloodied` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Bloodied_*.png`；产物 `src/assets/processed/zombies/bloodied-directional-custom.png`、`bloodied-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.8 生成，流程见 `docs/execution/2026-08-20-bloodied-headless-art-resource-rework.md` | 不适用 | 项目自有 |
| 基础感染体（项目生成） | Headless 自生成方向表与图鉴立绘 | 已接入 | `headless` 的四方向 `2048×2048` 移动表（单帧 `512`）与 `512×512` 图鉴立绘 | 全部战斗模式与怪物图鉴；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 源图 `src/assets/generated/zombies/Headless_*.png`；产物 `src/assets/processed/zombies/headless-directional-custom.png`、`headless-portrait.png` | 无外部来源，本地图片代理按 `docs/design/ZOMBIE_PROMPTS.md` 6.9 生成，流程见 `docs/execution/2026-08-20-bloodied-headless-art-resource-rework.md` | 不适用 | 项目自有 |
| 感染体扩展 | Zombies 1.1 | 遗留预载 | `zombie-NESW.png`、`bloody_zombie-NESW.png`、`headless_zombie-NESW.png` 三张仍加载；rotting 原表不再加载。四类实际视觉皆已项目生成 | `PreloadScene`、`zombieVisuals.ts` 旧布局；无当前实体 / 图鉴消费，仍保留游戏内署名 | `src/assets/zombie-1.1/`；原始归档 `src/assets/zombie-1.1.zip` | [OpenGameArt](https://opengameart.org/node/82939) | 来源页归档；仓库保留原始 ZIP | OGA-BY 3.0+ 或 CC-BY 3.0+，发布时需要署名 |
| 重型感染体 | Zombie and Skeleton 32x48 | 已下载未接入 | 旧 bloater 来源；当前已使用 `bloater-directional-custom.png` 与独立立绘 | 无当前运行时加载 / 消费，原图归档保留 | `src/assets/downloaded/zombies/zombie-and-skeleton-32x48/` | [OpenGameArt](https://opengameart.org/content/zombie-and-skeleton-32x48) | [原始 PNG](https://opengameart.org/sites/default/files/zombie_n_skeleton2.png) | CC0 1.0 |
| 独立 Boss | Warlock's Gauntlet Armored Crawler / Kliver / Scorpion / Gargant Boss | 已下载未接入 | 四个 Boss 的旧移动、攻击、死亡帧条；当前四套动作与立绘均已换为项目生成产物 | 无当前运行时加载 / 消费，原图与署名保留 | `src/assets/downloaded/zombies/warlocks-gauntlet-bosses/` | [Armored Crawler](https://opengameart.org/content/top-down-armored-crawler-animations)；[Kliver](https://opengameart.org/content/top-down-pigeared-monster-animated)；[Scorpion](https://opengameart.org/content/top-down-scorpion-animated)；[Gargant](https://opengameart.org/content/top-down-gargant-monster-animated) | 各来源页原始 PNG，精确链接与哈希见本地 `SOURCE.md` | CC-BY 3.0；随仓库分发原图时保留 rAum、jackFlower、DrZoliparia、Neil2D 署名，不再误列为当前游戏素材 |
| 俯视感染体 | FreeArt - Topdown Zombies | 已下载未接入 | `ZombieWalk_odd_fast.gif` 曾生成 oddity 帧条，现用项目生成方向表；旧 GIF 和帧条归档 | `process_zombie_assets.py` 历史入口，无当前运行时加载 / 消费 | `src/assets/downloaded/zombies/freeart-topdown-zombies/` | [OpenGameArt](https://opengameart.org/content/freeart-topdown-zombies) | [原始 ZIP](https://opengameart.org/sites/default/files/FreeArt_Topdown_Zombies_0.zip) | CC0 1.0 |
| 3D 人物备选 | Kenney Animated Characters Retro | 已下载未接入 | FBX 人类和僵尸模型、idle/run/jump 动画；当前 2D Phaser 战场不加载 | 当前无运行时使用位置 | `src/assets/kenney_animated-characters-retro/`；原始归档 `src/assets/kenney_animated-characters-retro.zip` | [Kenney](https://kenney.nl/assets/animated-characters-retro) | [原始 ZIP](https://kenney.nl/media/pages/assets/animated-characters-retro/93305a3c49-1774772819/kenney_animated-characters-retro.zip) | CC0 1.0 |

### 2026-09-08 补齐的当前项目生成资源

| 资源 | 状态 | 原图 / 产物 | 管线与消费 |
| --- | --- | --- | --- |
| tank、rotting、bloater、crawler、stalker、oddity | 已接入，6 套共 12 张 | `src/assets/generated/zombies/` 内对应源图；`processed/zombies/{id}-directional-custom.png` 与 `{id}-portrait.png` | `scripts/zombie_asset_specs.json`、`generate_zombie_assets.mjs`、`process_zombie_sprites.py`；`zombieVisuals.ts` → `GameAssetManager` → `Zombie` / `MonsterLibraryScene` |
| tank_boss、bomber_boss、hunter_boss、matriarch_boss | 已接入，4 套共 20 张 | `generated/zombies/{TankBoss,BomberBoss,HunterBoss,MatriarchBoss}_*.png`；每套移动、攻击、死亡×2、立绘 | 同一生成 / 处理管线；移动与攻击各 4 帧，死亡两条各 4 帧，运行时旋转，不再派生自 Warlock's Gauntlet |

加上上表 8 类已登记普通感染体，当前共 **14 类普通感染体 + 4 个 Boss、48 张项目生成 PNG**。旧 8 张预载原表另计，不能混成 56 张当前实体视觉。来源与历史结果见 [`2026-08-21-remaining-infected-and-boss-art.md`](execution/2026-08-21-remaining-infected-and-boss-art.md)；本次只核对静态映射，不重跑历史美术门控。

### 图鉴肖像候选：Mini Zombie Pack（ODDBLOT）

| 状态 | 用途结论 | 本地路径 | 来源页面 | 许可证 |
| --- | --- | --- | --- | --- |
| 候选未接入 | 仅适合作为档案肖像候选；本轮不生成或提交派生文件 | `.asset-candidates/oddblot-mini-zombie-pack/`（Git 忽略） | [itch.io](https://oddblot.itch.io/mini-zombie-pack) | 允许商业/非商业使用和修改；禁止单独售卖素材；禁止用于训练 AI；署名非强制，可署名 Rebecca H / ODDBLOT |

2026-08-04 已完成以下核对：

1. 候选目录已有 `SOURCE.md`、原始 ZIP SHA-256、包内授权原文和四组预览图。
2. 四张 512px PNG 均为透明背景，但属于正面/三分之四视角手绘静态插画，与俯视像素战斗资产不一致。
3. 四个角色不足以覆盖 18 类感染体；翻转、染色和局部裁切会造成档案身份与战斗外观脱节。
4. 未接线的 `monsterPortraits.ts` 与只做原样解压的处理脚本已删除，仓库内没有 ODDBLOT 派生文件。
5. 因本轮没有接入或提交素材，项目 Credits 暂不增加 ODDBLOT；未来重新接入时必须同步署名/许可页面与实际使用清单。

四个固定关卡 Boss 已改用同一来源、同一作者组的独立战斗视觉。静态肖像不作为 Boss 战斗视觉替代方案。

## 3. 武器与军械资源

| 资源类型 | 资源包 | 状态 | 用途 | 使用位置 | 本地路径 | 来源网站及页面 | 原始下载 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 枪械精灵表 | Pixel Art Guns - 128x128 | 仅作处理源 | 生成 SPAS-12、MP5、M4A1、AK-47、Barrett M82、RPG-7、M79 七张战场透明图。单元格烘有型号名文字与浅灰底，运行时不再直接加载 | 仅 `process_weapon_assets.py` | `src/assets/downloaded/weapons/pixel-art-guns-128x128/` | [OpenGameArt](https://opengameart.org/content/pixel-art-guns-128x128) | [原始 PNG](https://opengameart.org/sites/default/files/spritesheet-guns.png) | CC0 1.0 |
| 手枪/霰弹枪素材 | 486 Shotgun + Desert Eagle | 仅作处理源 | 生成战场 `pistol.png`（沙漠之鹰）。运行时不再直接加载 | 仅 `process_weapon_assets.py` | `src/assets/downloaded/weapons/486-shotgun-desert-eagle/` | [OpenGameArt](https://opengameart.org/content/486-shotgun-desert-eagle) | [原始 PNG](https://opengameart.org/sites/default/files/486_parallelo_3.png) | CC0 1.0 |

## 4. 运行时派生资源

派生资源不单独改变许可证，必须同时保留原始资源、来源记录和生成脚本。

| 派生资源 | 原始来源 | 生成方式 | 用途与使用位置 | 维护要求 |
| --- | --- | --- | --- | --- |
| `src/assets/processed/zombies/crawler-strip.png` | Top down shooter animated 64x64 的 `zombie.gif` | `scripts/process_zombie_assets.py` 按原帧顺序转换为 PNG 横向帧条 | 已停用；当前 crawler 使用项目生成方向表与立绘，无运行时加载 | 随归档保留 CornerLord 署名与原始 GIF；不得把旧帧条重新记为当前视觉 |
| `src/assets/processed/zombies/stalker-strip.png` | Top down shooter animated 64x64 的 `zombie 2.gif` | `scripts/process_zombie_assets.py` 按原帧顺序转换为 PNG 横向帧条 | 已停用；当前 stalker 使用项目生成方向表与立绘，无运行时加载 | 随归档保留 CornerLord 署名与原始 GIF；重新接入时同步清单 |
| `src/assets/processed/zombies/oddity-strip.png` | FreeArt 的 `ZombieWalk_odd_fast.gif` | `scripts/process_zombie_assets.py` | 已停用；当前 oddity 使用项目生成方向表与立绘，无运行时加载 | 原始 GIF 与脚本必须同时保留 |
| `src/assets/processed/zombies/runner-directional-custom.png`、`runner-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Runner_*.png`（洋红键控底） | `scripts/generate_zombie_assets.mjs runner` 生成候选，`scripts/process_zombie_sprites.py runner` 键控抠图、2×2 切帧、右向镜像、共用系数归一、方向表组装 | `runner`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 生成源图与脚本必须同时保留；候选检视用 `scripts/inspect_zombie_candidates.py`，成品朝向门控用 `scripts/verify_directional_sheet.py`。右向帧由左向镜像得到，不单独生成 |
| `src/assets/processed/zombies/lurker-directional-custom.png`、`lurker-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Lurker_*.png`（洋红键控底） | 同上管线，`scripts/*_zombie_*` 三件套按 id 取 `scripts/zombie_asset_specs.json` 配置；采用版本 `v01` | `lurker`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 颅顶暴露组织必须保持暗红褐色：偏粉会命中洋红键控判据被抠成透明洞，而颅顶正是本类唯一识别特征。后处理后须复核无封闭空洞 |
| `src/assets/processed/zombies/bomber-directional-custom.png`、`bomber-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Bomber_*.png`（洋红键控底） | `scripts/generate_zombie_assets.mjs bomber` 生成候选，`scripts/process_zombie_sprites.py bomber` 键控抠图、2×2 切帧、右向镜像、共用系数归一、方向表组装 | `bomber`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 候选检视用 `scripts/inspect_zombie_candidates.py`，成品朝向门控用 `scripts/verify_directional_sheet.py`。圆胖体型下行间轮廓 IoU 会饱和，朝向判据以自镜像对称度落差为准 |
| `src/assets/processed/zombies/drifter-directional-custom.png`、`drifter-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Drifter_*.png`（洋红键控底） | 同上管线，`scripts/*_zombie_*` 三件套按 id 取 `scripts/zombie_asset_specs.json` 配置；采用版本 `v02` | `drifter`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 惨白皮肤的阴影必须是冷蓝灰而非淡紫：淡紫会命中洋红键控判据被抠成透明洞，而惨白尸体的阴影在美术上最常见的画法恰好就是淡紫，属高发风险。垂落绷带须贴身且与手臂相连，飘成长条会被算成额外连通域并撑大共用缩放框 |
| `src/assets/processed/zombies/bloodied-directional-custom.png`、`bloodied-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Bloodied_*.png`（洋红键控底） | 同上管线，按 id 取 `scripts/zombie_asset_specs.json` 配置；采用版本 `v03`（只重生成 `left`，其余四张逐字节复用 `v01`） | `bloodied`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 血污必须是暗红褐/铁锈红。注意纯红血是安全的（红色蓝通道低，`min(r,b)` 就低），真正会被抠成透明洞的只有粉红/洋红血高光。基准图不得带屠宰器械，负面词已压掉九种。厚重宽肩会让侧向对称度天然偏高（实测 0.550），朝向以体型无关的落差判据为准 |
| `src/assets/processed/zombies/headless-directional-custom.png`、`headless-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Headless_*.png`（洋红键控底） | 同上管线；采用版本 `v03`（只重生成 `left`，其余四张逐字节复用 `v01`） | `headless`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 颈部断面组织必须是暗红褐 + 苍白椎骨：偏粉会命中洋红键控判据被抠成透明洞，而断面正是本类唯一识别特征。本类需要 spec 的 `frontView` 钩子覆盖共用骨架的"头顶和脸可见"，否则与"无头"自相矛盾。`down` vs `up` 轮廓 IoU 天然偏高（实测 0.851，无头导致正背外轮廓几乎相同），须用内容差异判据交叉核对，并由人目视确认正背可区分 |
| `src/assets/processed/zombies/feral-directional-custom.png`、`feral-portrait.png` | 项目生成源图 `src/assets/generated/zombies/Feral_*.png`（洋红键控底） | 同上管线，`scripts/*_zombie_*` 三件套按 id 取 `scripts/zombie_asset_specs.json` 配置；采用版本 `v02`（只重生成 `left`、`up`，其余三张逐字节复用 `v01` 以保持 I2I 身份锚点） | `feral`；`PreloadScene`、`GameAssetManager`、`Zombie`、`MonsterLibraryScene` | 裸露血肉（肋骨间隙、撕裂下颌）必须保持暗红褐/干涸血色：偏亮粉会命中洋红键控判据被抠成透明洞，而这两处正是本类识别特征。提示词必须明写双足，否则会画成四足爬行而与 `crawler`、`stalker` 撞形态。弹跳步态天然伴随高度起伏，候选级"四帧高度差 ≤18%"判据对本类偏紧，成品级 20% 上限才是有效门控 |
| `src/assets/processed/weapons/pistol.png` | 486 Shotgun + Desert Eagle | `scripts/process_weapon_assets.py` 精确裁切并保留透明边距 | 沙漠之鹰侧视图标：HUD、整备、武器库与掉落；玩家持枪使用独立俯视图 | 裁切后保持原比例与透明边距，不与俯视图的握持锚点混用 |
| `src/assets/processed/weapons/{shotgun,smg,rifle,ak47,barrett,rpg,m79}.png` | Pixel Art Guns - 128x128 | `scripts/process_weapon_assets.py` 按已确认帧号裁切并清除背景 | 七把武器侧视图标：HUD、整备、武器库与掉落；不是玩家持枪贴图 | 修改帧号或背景算法时重新核对全部武器 |
| `src/assets/processed/environment/prop-{oil-barrel,flour-barrel}.png` | FreeArt - Topdown extras | `scripts/process_environment_assets.py` 从原始 ZIP 读取桶体，统一调色、缩放和透明边距 | 固定关卡与无尽模式摆放的油桶、面粉桶；两者同时作为可携带道具的掉落物与 HUD 道具槽图标 | 两类桶保持同一轮廓，只通过材质色区分；不得直接引用原始大图。52×48 的长宽比由 `Pickup` 按容纳框内接保留，改动尺寸时不要改回拉伸 |
| `src/assets/processed/environment/prop-mine.png` | CC0 Explosive Icons | 处理脚本精确裁切灰色爆炸物图标，压低高度并加入状态灯 | 地雷场景物与地雷掉落 | 保持红色状态灯可见，显示尺寸不得小于实机验收基线 |
| `src/assets/processed/environment/pickup-ammo.png` | Ammo Pack | 处理脚本降饱和、压暗并补齐透明边距 | 全部弹药掉落 | 数量标签由 `Pickup` 叠加，原图不烘焙文字 |
| `src/assets/processed/environment/pickup-enhancement.png` | Medicine Pack 16x16 | 精确裁切血袋并做青色调色 | 强化包掉落 | 保持最近邻采样，不直接加载原始图标表 |
| ~~`src/assets/processed/environment/pickup-health.png`~~ | Medicine Pack 16x16 | 同上管线裁切医疗包 | **已退役**：2026-08-22 起生命掉落被药品掉落取代，运行时不再加载。文件与处理脚本保留，恢复即时回血掉落时可直接接回 | 恢复时需同步补回 `ENVIRONMENT_TEXTURE_KEYS.pickupHealth` 与 `PreloadScene` 的加载 |
| `src/assets/processed/environment/bullet-{friendly,explosive,enemy}.png` | Endless Midnight: Zombie Swarm assets | 从原始 ZIP 提取弹迹和火箭，统一透明画布、功能色与 alpha | 玩家普通弹、爆炸弹和敌方投射物 | 小弹体允许运行时辉光与武器色着色，但位图主体必须保留 |
| `src/assets/processed/effects/{flame-jet,flame-blob,fire-patch,muzzle-heavy,muzzle-rifle,muzzle-shotgun,smoke-puff,explosion,dust-cloud}.png` | 项目生成源图 `src/assets/generated/effects/*_4.png`（洋红键控底或上游透明底） | `scripts/generate_effect_assets.mjs <id>` 生成 2×2 四帧候选，`scripts/process_effect_assets.py <id>` 键控抠图、切格、**四帧取共用外接框**后组装成横向帧条 | 全部武器枪口焰、喷火、地面燃烧区、爆炸、余烟与粉尘/寒雾阻挡区；`PreloadScene`、`GameAssetManager`、`EffectSpritePool`、`AreaEffectFactory`、`WeaponEffectManager` | 帧尺寸必须与 `src/config/effectVisuals.ts` 的登记值逐项一致，由 `tests/effect-strip-assets.test.ts` 锁住：不一致时 `prepareEffectFrames` 只打一行 warn 就跳过切帧，表现退回纯色图元而不报错。四帧必须共用外接框，逐帧裁剪会让枪口焰在枪口前后抖动。`dust-cloud` 必须保持严格中性灰白（实测平均饱和度 7.6，最高 27），它靠运行时染 `LingerDef.color` 同时表达面粉粉尘与冷冻寒雾，带色偏的源图染青后会偏成脏绿 |

### 2026-09-08 派生资源补登

| 派生资源 | 原始来源 | 生成方式 | 用途与使用位置 | 维护要求 |
| --- | --- | --- | --- | --- |
| `src/assets/processed/environment/prop-{firebomb,dust-canister,demo-charge,cryo-canister}.png` | 项目 AI 原图 `src/assets/generated/tactical-devices/prop-*-v01.png` | `scripts/generate_prop_item_assets.mjs` + `scripts/prop_item_specs.json` + `scripts/process_prop_item_assets.py` | 四种战术道具、掉落物与 HUD 图标，均 46×38；`PROP_TEXTURE_KEYS` → `Prop` / `Pickup` / HUD | 不是外部 CC0 下载图；2026-09-30 四张采用原图归档且两次逐字节复现通过，见 §10.2 |
| `src/assets/processed/effects/{blood-particle,spark-particle}.png` | 项目 Pillow 确定性绘制，无外部像素源 | `scripts/generate_particle_assets.py` | 两张 16×16 静态粒子；`PARTICLE_ASSET_KEYS` → `ParticleSpritePool` → `GameScene` 血液 / 命中火花、`AreaEffectFactory` 爆炸火花 | 不属于九张序列帧；两文件共 310 字节，指纹见 CSV；遵守血液 / 闪光设置与池生命周期 |
| `src/assets/processed/ui/{keycap,crosshair,panel-frame,icon-*}.png` | 项目 Pillow 确定性绘制，无外部像素源 | `scripts/generate_ui_assets.py` | 9 张共 1,722 字节；按键帽 80×32、准星 32×32、八块拼合边框 48×48、六图标 24×24；`UI_ASSET_KEYS` → 公共控件 / 设置 / 战斗 | 2026-10-10 新增七张 1,225 字节，来源见 `processed/ui/SOURCE.md`，指纹见 CSV；不标第三方 CC0，不取代文字和命中区 |
| `src/assets/processed/environment/battlefield-{level_1,level_3,…,level_10,endless}-{ground,rail,boundary}.png` | 已归档的第二关 `battlefield-level2-*` 三张母版 | `scripts/generate_battlefield_variants.py` 仅调色，不重新选外部素材 | 十组共 30 张；每组 32×32 地面、1280×116 铁轨、1280×20 边界；`PreloadScene` → `BATTLEFIELD_TILE_SETS` → `BattlefieldRenderer` | 继承 Kenney / rubberduck / titmouse001 三包 CC0 来源；不是十套全新原创场景；总计 37,461 字节，逐文件指纹见 CSV |

## 5. 项目内程序化美术

| 资源类型 | 状态 | 用途 | 使用位置 | 来源网站及链接 |
| --- | --- | --- | --- | --- |
| 战场可读性叠层与纹理缺失回退 | 项目内生成 | 11 个主题已有位图地面 / 铁轨 / 边界；程序绘制仍负责主题细节、道路 / 危险区可读性及任一贴图缺失时的回退，不再把其余关卡写成纯程序地面 | [`src/systems/BattlefieldRenderer.ts`](../src/systems/BattlefieldRenderer.ts)；`GameScene` | 项目源码，无外部来源 |
| 第二关地面基底 / 铁轨带 / 边界带（G5-2） | 外部 CC0 派生 | 第二关的三张 CC0 派生位图，同时作为 G5-5 其余十个主题的调色母版；完整 33 张位图与尺寸见 §4 / CSV | [`scripts/process_battlefield_environment_assets.py`](../scripts/process_battlefield_environment_assets.py) 产出 `src/assets/processed/environment/battlefield-level2-{ground,rail,boundary}.png`；尺寸登记 [`src/config/environmentTextures.ts`](../src/config/environmentTextures.ts)；运行时 `PreloadScene` 加载、`BattlefieldRenderer` 消费 | Kenney RPG Urban Pack + Modern City Extension + Railway line terrain（均 CC0，见 §6）。选格依据 [`scripts/inspect_battlefield_tile_candidates.py`](../scripts/inspect_battlefield_tile_candidates.py)；派生文件沿用原始 CC0 许可 |
| 第二关战术读数层（G5-2） | 项目内生成 | 中央维修通道、出生标识、两侧危险区；刻意保持程序化，位图化会混入地面纹理并削弱警报明度差 | `BattlefieldRenderer.drawStationReadability()` | 项目源码，无外部来源 |
| 障碍物外观 | 项目内生成 | `process_environment_assets.py` 生成 `container`、`wreck`、`barricade` 位图；`Obstacle` 负责显示并与静态碰撞体对应 | [`scripts/process_environment_assets.py`](../scripts/process_environment_assets.py)、[`src/entities/Obstacle.ts`](../src/entities/Obstacle.ts)；10 个固定关卡 | 项目源码，无外部来源 |
| 爆炸与区域可读性图元 | 项目内生成 | 冲击环、预警、区域轮廓和辅助反馈仍为程序绘制；九张效果帧条与两张静态粒子单独见 §4，不混称纯程序特效 | [`src/systems/AreaEffectFactory.ts`](../src/systems/AreaEffectFactory.ts)、[`src/scenes/GameScene.ts`](../src/scenes/GameScene.ts) | 项目源码，无外部来源 |
| UI 面板、文字与拟声词 | 项目内生成 | 菜单、HUD、图鉴、结算、波次横幅与战斗文字；按键帽和准星两张位图另见 §4 | `src/scenes/` 下各 UI 场景 | 项目源码，无外部来源 |

## 6. 环境与交互物外部资源

| 资源类型 | 资源包 | 状态 | 用途 | 本地路径 | 来源页面 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 桶类场景物 | FreeArt - Topdown extras | 仅作处理源 | 油桶、面粉桶（关卡摆放 + 可携带道具掉落） | `src/assets/downloaded/environment/freeart-topdown-extras/` | [OpenGameArt](https://opengameart.org/content/freeart-topdown-extras) | CC0 1.0 |
| 医疗与强化拾取物 | Medicine Pack 16x16 | 部分接入 | 强化包；医疗包派生的 `pickup-health.png` 已随生命掉落一起退役 | `src/assets/downloaded/environment/medicine-pack-16x16/` | [OpenGameArt](https://opengameart.org/content/medicine-pack-16x16) | CC0 1.0 |
| 弹药拾取物 | Ammo Pack | 仅作处理源 | 弹药箱 | `src/assets/downloaded/environment/ammo-pack/` | [OpenGameArt](https://opengameart.org/content/ammo-pack) | CC0 1.0 |
| 地雷 | CC0 Explosive Icons | 仅作处理源 | 场景地雷与地雷掉落 | `src/assets/downloaded/environment/cc0-explosive-icons/` | [OpenGameArt](https://opengameart.org/content/cc0-explosive-icons) | CC0 1.0 |
| 投射物 | Endless Midnight: Zombie Swarm assets | 仅作处理源 | 玩家弹迹、火箭、敌方弹迹 | `src/assets/downloaded/environment/endless-midnight-zombie-swarm-assets/` | [OpenGameArt](https://opengameart.org/content/endless-midnight-zombie-swarm-assets) | CC0 1.0 |
| 药品图标（绷带、急救） | 32px Medical Items | 已接入 | 右侧栏药品槽与药品掉落物 | `src/assets/downloaded/environment/airos-medical-items-32x32/` | [OpenGameArt](https://opengameart.org/content/32px-medical-items) | CC0 1.0 |
| 药品图标（能量饮料） | 32px Food Items | 部分接入 | 右侧栏药品槽与药品掉落物；包内其余三张食物图未使用 | `src/assets/downloaded/environment/airos-food-items-32x32/` | [OpenGameArt](https://opengameart.org/content/32px-food-items) | CC0 1.0 |
| 城市与郊外瓦片 | Kenney RPG Urban Pack | 部分接入 | 第二关地面母版（c9r16）及其余十主题调色派生；每主题一张，共 11 张地面图；其余 485 格未使用 | `src/assets/downloaded/environment/kenney-rpg-urban-pack/` | [Kenney](https://kenney.nl/assets/rpg-urban-pack) | CC0 1.0；486 项 16×16；包内 `License.txt` 已核对与页面标注一致 |
| 工业区扩展 | Modern City Extension | 部分接入 | 第二关边界母版（c34r2）及其余十主题调色派生，共 11 张边界图 | `src/assets/downloaded/environment/modern-city-extension/` | [OpenGameArt](https://opengameart.org/content/modern-city-extension) | CC0 1.0；896×736 图集，16×16 网格；作者 rubberduck；裸 PNG 无包内许可文件，已按页面声明补录 `LICENSE.txt` |
| 铁路地面 | Railway line including grass, sand and dirt terrain | 部分接入 | 第二关铁轨母版（c9r0 + c9r1）及其余十主题调色派生，共 11 张铁轨图；草地 / 沙地过渡未使用 | `src/assets/downloaded/environment/railway-line-terrain/` | [OpenGameArt](https://opengameart.org/content/railway-line-inclusing-grasssand-and-dirt-terrain) | CC0 1.0；256×256 图集，16×16 网格；作者 titmouse001；裸 PNG 无包内许可文件，已按页面声明补录 `LICENSE.txt` |

### 未接入场景候选资源

下表保留历史候选及其状态演变：RPG Urban Pack、Modern City Extension、Railway Line 已下载并用于母版及调色派生（见上表），其余仍未接入。2026-08-12 C-2 决策已在第二关落地，不把“推荐包”当成当前已加载资源。

| 资源类型 | 资源包 | 状态 | 计划用途 | 计划使用位置 | 来源网站 | 来源页面 | 许可证与注意事项 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 城市综合瓦片 | Kenney Roguelike Modern City | 候选未下载 | 道路、建筑、车辆、路灯、垃圾桶和城市地面；作为正式场景核心包 | 第三关封锁城区、无尽模式城市主题 | Kenney | [资源页面](https://kenney.nl/assets/roguelike-modern-city) | CC0；1036 项，优先级最高 |
| 城市与郊外补充 | Kenney RPG Urban Pack | **已于 2026-09-01 下载，见上表** | 草地、道路、围栏、植被、车辆、路障和街道杂物 | 第一关郊外、第二关废车站、第三关补充 | Kenney | [资源页面](https://kenney.nl/assets/rpg-urban-pack) | CC0；实测 486 项（本表原写 480，按包内实际数量修正），16x16 像素瓦片 |
| 工业区扩展 | Modern City Extension | **已于 2026-09-01 下载，见上表** | 工厂、仓库、工业地面、暗色窗户和建筑变化 | 第二关废车站、第三关封锁城区 | OpenGameArt | [资源页面](https://opengameart.org/content/modern-city-extension) | CC0；基于 Kenney Modern City 扩展，风格兼容 |
| 铁路地面 | Railway line including grass, sand and dirt terrain | **已于 2026-09-01 下载，见上表** | 铁轨以及草地、泥地和沙地过渡 | 第二关废车站 | OpenGameArt | [资源页面](https://opengameart.org/content/railway-line-inclusing-grasssand-and-dirt-terrain) | CC0；16x16。实测与另两包源密度一致，放大只需派生阶段统一整数倍 |
| 荒地与掩体 | Kenney Desert Shooter Pack | 候选未下载 | 土地、墙体、箱子、残骸、骨骸和战术标识 | 第一关郊外、无尽模式封锁区 | Kenney | [资源页面](https://kenney.nl/assets/desert-shooter-pack) | CC0；500 项，原色偏亮，接入前需统一色板 |
| 城市废墟 | Ruined Modern City Tileset | 候选未下载 | 破损建筑、裂纹道路、藤蔓和废墟边界 | 第三关封锁城区 | OpenGameArt | [资源页面](https://opengameart.org/content/ruined-modern-city-tileset) | CC-BY 4.0；32x32，使用时必须新增署名 |
| 道路与交通细节 | Street Tiles | 候选未下载 | 简单 32x32 道路、路口、标线和人行道 | 第三关或场景原型 | OpenGameArt | [资源页面](https://opengameart.org/content/street-tiles) | CC0；内容较少，适合作为补充而非主包 |
| 高细节城市道路 | LPC Streets | 候选未下载 | 道路标线、路口、交通灯和城市道路组合 | 第三关封锁城区 | OpenGameArt | [资源页面](https://opengameart.org/content/lpc-streets) | CC-BY-SA 3.0 / GPL 3.0；署名和派生约束较重，不建议首批引入 |
| 高细节车辆与街景 | Skorpio's SciFi Sprite Pack | 候选未下载 | 俯视车辆、路灯、护栏、路面和反乌托邦街景 | 第三关封锁城区 | OpenGameArt | [资源页面](https://opengameart.org/content/lpc-skorpios-scifi-sprite-pack) | CC-BY-SA 3.0 / GPL 3.0；需与 LPC Streets 一并管理署名 |

### 按关卡推荐的 CC0 组合

以下纯 CC0 组合是位图关卡的推荐配方。本节原标题为「历史候选组合（当前不接入）」，
与本文档 §6「未接入场景候选资源」上方记录的 C-2 决策（2026-08-12 用户确认，第二关改用正式位图瓦片）
直接矛盾；按 `PROJECT_MASTER_PLAN.md` §1.3 事实优先级以 C-2 为准，2026-09-01 改写本节标题与措辞。

第二关一行是已落地的母版来源；其他主题当前仅复用该母版调色，未因此落实下表所有推荐组合。只有上表明确登记的三包已接入，其他组合仍是按需增强建议：

| 关卡 | 推荐资源组合 | 主要用途 |
| --- | --- | --- |
| 第一关：郊外 | RPG Urban Pack；按需补充 Desert Shooter Pack | 草地、泥地、围栏、植被、箱子和外围废弃物 |
| 第二关：废车站 | Modern City Extension + Railway Line + RPG Urban Pack | 铁轨、工业仓库、车辆、交通锥、集装箱和废料 |
| 第三关：封锁城区 | Roguelike Modern City + Modern City Extension | 城市道路、建筑边界、车辆、路障和封锁设施 |
| 无尽模式 | 从已接入场景包建立独立白名单 | 避免无尽模式成为多个素材包的无规则混用区 |

## 7. 场景资源规格与缺口

下表约束后续独立主题美术的增强方向，不表示现有 11 个主题仍缺位图；现状为三张母版 + 十组调色派生，独立构图与长期观感仍需后续设计 / 验收。

| 资源类型 | 用途 | 预期使用位置 | 优先规格 |
| --- | --- | --- | --- |
| 主地面瓦片 | 草地、泥地、沥青、混凝土、铁轨和人行道 | `BattlefieldRenderer` 的正式位图替代或补充层 | 正交俯视；16x16 或 32x32；可无缝拼接 |
| 边界资源 | 围栏、墙体、建筑边缘、废墟和封锁线 | 世界四周及不可进入区域 | 轮廓清楚；不遮挡出生预警和 HUD |
| 可碰撞障碍 | 集装箱、废车、路障、沙包和木箱 | `Obstacle` | 外观尺寸必须能与矩形碰撞体对齐 |
| 非碰撞细节 | 垃圾、碎石、血迹、轮胎印、线缆和杂草 | 地面装饰层 | 低对比度；不得干扰子弹、掉落和危险区识别 |
| 环境动态 | 烟尘、火星、闪灯和风动细节 | 场景动态层 | 短循环、低粒子数量、可统一关闭 |
| 危险与出生标识 | 敌人入口、Boss 入场、爆炸与区域技能预警 | 战斗提示层 | 不只依赖颜色；必须高于场景装饰层 |

## 8. 维护规则

### 新增外部资源

1. 原始文件存入 `src/assets/downloaded/<类型>/<资源包>/`，不得覆盖来源文件。
2. 每个资源包必须包含 `SOURCE.md`，记录标题、作者、来源页面、下载链接、许可证、下载日期和文件说明。
3. 仓库中必须保留对应 `LICENSE*`；CC-BY、OGA-BY、CC-BY-SA 还要更新 `ATTRIBUTION.md`。
4. 在本台账中新增记录，初始状态只能是“已下载未接入”。
5. 完成 `PreloadScene` 和运行时映射后，才能改为“已接入”或“部分接入”。

### 新增派生资源

1. 输出存入 `src/assets/processed/<类型>/`。
2. 优先通过脚本生成，脚本放入 `scripts/`。
3. 台账必须记录原始来源、生成脚本、用途和运行时使用位置。
4. 派生文件沿用原始资源许可证，不因裁切、转帧或调色自动变为项目自有资源。

### 替换或停用资源

1. 先确认所有导入、纹理 key、动画和实体引用已迁移。
2. 不直接删除原始来源、许可证和署名记录。
3. 停用资源改为“已下载未接入”，并在用途栏说明替代资源。
4. 发布前根据实际运行时资源生成最终 Credits，不对未使用候选资源做无意义署名。

## 9. 发布前授权检查

按“运行时分发”与“源码仓库归档”分别核对，不能只给整个下载目录笼统署名：

1. 当前仍预载的 Zombies 1.1 三张旧表：保留 Svetlana Kushnariova (Cabbit) 与 Jordan Irwin (AntumDeluge) 署名、来源及适用的 OGA-BY / CC-BY 原文，即便实体已不显示它们。
2. 当前枪声：Vincent Sevedge / Tabasco，CC-BY 3.0，12 段裁切文件；见 AUDIO 台账与运行时清单。
3. 阿里巴巴普惠体 3.0：官方中英文法律声明已归档，当前 WOFF2 与官方同字节；保留声明与版权信息，不扩大为任意分发 / 再授权许可。
4. Ghostbyte、CornerLord、Warlock's Gauntlet、Tiamalt 等旧素材不再列为当前游戏加载来源，但随仓库分发原图 / 派生归档时仍保留各自署名和许可。
5. TakWolf 的 Ark Pixel Font 已退出运行时，仓库保留文件时仍需附 SIL OFL 1.1 原文。
6. 根级源码许可证尚未选定；项目 AI 生成 / 程序绘制不自动成为 CC0。正式发布物需携带可访问的许可材料，本批未构建或核验部署包。

CC0 资源不强制署名，但仍保留作者和来源记录，便于追溯。

## 10. 关联文档

1. [`src/assets/downloaded/characters/ATTRIBUTION.md`](../src/assets/downloaded/characters/ATTRIBUTION.md)
2. [`src/assets/downloaded/zombies/ATTRIBUTION.md`](../src/assets/downloaded/zombies/ATTRIBUTION.md)
3. [`src/assets/downloaded/characters/README.md`](../src/assets/downloaded/characters/README.md)
4. [`src/assets/downloaded/zombies/README.md`](../src/assets/downloaded/zombies/README.md)
5. [`src/assets/downloaded/weapons/README.md`](../src/assets/downloaded/weapons/README.md)
6. [`docs/execution/2026-07-28-runtime-art-assets.md`](execution/2026-07-28-runtime-art-assets.md)

## 10.1 武器侧视与俯视资源（2026-09-08 核对）

| 资源 | 状态 | 用途 | 本地路径 | 来源 | 许可证 |
| --- | --- | --- | --- | --- | --- |
| Minigun - User Interface and rollcage barrel | 仅作型号参考 | 加特林的枪管束造型参考。2026-08-22 重画侧视图标后，产物**不再包含本素材的任何像素**；归档保留，署名义务不变 | `src/assets/downloaded/weapons/tiamalt-minigun/` | [OpenGameArt](https://opengameart.org/content/minigun-user-interface-and-rollcage-barrel) | CC-BY 3.0，作者 Tiamalt |
| Flamethrower | 仅作配色参考 | 喷火器钢铁与燃料罐配色参考；产物为项目自绘，不含本素材像素 | `src/assets/downloaded/weapons/thejosh-flamethrower/` | [OpenGameArt](https://opengameart.org/content/flamethrower-0) | CC0，作者 TheJosh |
| Kenney Topdown Shooter `weapon_machine.png` | 派生用途已取消 | 曾作为黄金 M249 的基础轮廓（重着色）。2026-08-22 起 M249 侧视图标为项目自绘，不再派生自本文件 | `src/assets/downloaded/characters/kenney-topdown-shooter/PNG/weapon_machine.png` | [OpenGameArt](https://opengameart.org/content/topdown-shooter) | CC0，作者 Kenney |
| `gatling.png` / `golden_m249.png` / `flamethrower.png` | 已接入 | HUD 槽位、拾取物、战前整备与武器图鉴的**侧视图标**（实机改用俯视图，见下一行） | `src/assets/processed/weapons/` | 项目内 AI 生成（`gpt-image-2`）：`scripts/generate_weapon_assets.mjs` + `scripts/weapon_side_specs.json` 出候选，`scripts/inspect_weapon_side_candidates.py` 检视，`scripts/process_weapon_side_assets.py` 键控与降采样；画幅锁定 132x48 | 项目内生成资产 |
| 17 把武器的**俯视实机贴图** | 已接入 | 玩家手上的武器层。与侧视图标分开：关卡是正俯视，侧视枪的下垂弹匣与握把在俯视下等于横向支出，读成「贴了一张侧面图」 | `src/assets/processed/weapons/topdown/` | `scripts/process_weapon_topdown_assets.py` + `scripts/weapon_topdown_specs.json`（项目自绘，配色取自各枪侧视图实测主色） | 项目自绘 |

### 第二批六把侧视图标

| 资源 | 状态 | 用途 | 本地路径 | 来源 | 许可证 |
| --- | --- | --- | --- | --- | --- |
| 第二批六把武器的侧视图标 | 已接入 | M16A4、AA-12、双持乌兹、特斯拉、磁轨炮、冷冻喷射器的 HUD / 整备 / 武器库 / 掉落图标 | `src/assets/processed/weapons/{m16a4,aa12,dual_uzi,tesla,railgun,cryo_sprayer}.png` | 项目程序绘制：`scripts/process_heavy_weapon_profiles.py` + `scripts/weapon_profile_specs.json` + `scripts/lib_weapon_draw.py`；与三张重火力 AI 图标分开 | 项目生成，未指定独立对外许可证 |

侧视 17 张 = 8 张第三方 CC0 派生 + 3 张 AI 生成 + 6 张程序绘制；俯视 17 张均为程序绘制。实际文件与指纹见 CSV，不沿用历史“11 把”口径。

## 10.2 来源追溯与剩余归档

1. 角色 / 感染体 / 九张效果帧条的原图已在 `src/assets/generated/` 受版本控制，处理链见各节。
2. 三张 AI 重火力侧视采用原图于 2026-11-09 从本机现存 v01 候选核验并原样归档至 `src/assets/generated/heavy-weapons/`。候选及归档副本均逐字节复现现有成品，见该目录 `SOURCE.md`、`REPRODUCTION.json`；未重新生图、未改运行时 PNG 或素材许可。四张 AI 战术道具已于 2026-09-30 归档至 `src/assets/generated/tactical-devices/`，不重复列为缺料。归档关闭来源链缺口，不代替生成视觉对外许可决策。
3. 两张静态粒子、两张 UI 与环境调色派生不依赖新外部服务；本轮只核对脚本与文件元数据，没有运行生成脚本。
4. `prop-lure-station.png` 与 `prop-countershot.png` 已于 2026-09-28 补入清单和预加载；采用原图及逐字节指纹见 `src/assets/generated/tactical-devices/SOURCE.md`。均为 46×38 项目生成资产，不自动标为 CC0；`LureSystem` 和 `CountershotProjectile` 分别消费。新增 5,604 字节运行时产物，浏览器显示与玩法仍待验。

## 11. 字体资源

| 资源 | 状态 | 用途 | 使用位置 | 本地路径 | 来源与版本 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 阿里巴巴普惠体 3.0 `55 Regular` | 已接入；官方全文已归档 | 全部 Phaser Text 的简体中文、西文、数字与符号 | `src/ui/fonts.ts`、`BootScene`、全部场景/实体/系统文字 | `src/assets/downloaded/fonts/alibaba-puhuiti-3/` | [alibabafonts.com](https://www.alibabafonts.com/)，版本 `3.01`；2026-09-08 官方 WOFF2 与仓库文件同字节 | 免费、普通的商业 / 非商业使用许可，受官方法律声明约束；中英文全文和原始正文快照见本地 `LEGAL-STATEMENT.txt` / `LEGAL-STATEMENT.source.json`，来源和指纹见 `SOURCE.md`；不是 CC0 / OFL |
| 方舟像素字体 12px Proportional `zh_cn` | 已退出运行时（文件保留） | 2026-08-12 前的 UI 字体，现不再被加载 | 无 | `src/assets/downloaded/fonts/ark-pixel-font-12px-proportional/` | [TakWolf/ark-pixel-font](https://github.com/TakWolf/ark-pixel-font)，官方发布 `2026.08.11` | SIL OFL 1.1；作者 TakWolf；仓库仍分发该文件，须继续保留许可证原文 |

字体署名汇总见 [`src/assets/downloaded/fonts/ATTRIBUTION.md`](../src/assets/downloaded/fonts/ATTRIBUTION.md)。

普惠体原文已通过有效 HTTPS 从官方链接的公开页面取得；转换、修改、单独定价出售、转让与转授权等限制以完整声明为准，不使用旧摘要代替。当前字体未转换或子集化，本批不作额外法律授权决定。统一入口为 [`RUNTIME_ASSET_MANIFEST.md`](RUNTIME_ASSET_MANIFEST.md)、[`RUNTIME_ASSET_INVENTORY.csv`](RUNTIME_ASSET_INVENTORY.csv) 与 [`2026-09-08-g7-asset-governance.md`](execution/2026-09-08-g7-asset-governance.md)。
