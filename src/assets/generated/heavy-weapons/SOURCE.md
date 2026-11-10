# 三张重火力侧视图标采用原图

## 来源与采用依据

2026-11-09 在本机 `TmpGenerate/` 找到三张现存 v01 候选。使用既有 `process_weapon_side_assets.build_icon` 在内存处理，三张输出 PNG 均与现有运行时成品逐字节一致后原样复制到本目录；再从本目录复现一次，三张仍完全一致。没有重新生图、放大成品或覆盖运行时文件。

历史生成管线为 `scripts/generate_weapon_assets.mjs` 与 `scripts/weapon_side_specs.json`。没有逐图生成回执，不补造生成日期、调用结果或作者签认。归档证明采用来源与处理可复现，不自动授予源码或生成视觉的对外使用许可。

## 原图指纹

三张原图均为 1254×1254，不进入运行时加载集合。

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `weapon-gatling-icon-v01.png` | 1177519 | `e38050371bf47c7f3269c21a675d36fd1fef6d9ceb7fbb780491898dbeaf8816` |
| `weapon-golden-m249-icon-v01.png` | 528766 | `30f16eb6a2345fee636a3d2aa987d07b42d54633659af0547500941a92da8eb8` |
| `weapon-flamethrower-icon-v01.png` | 1131384 | `bc027a948d154ef321cb99f254fe793b766cd920e02f4b9be17676e76c52c231` |

## 成品指纹

相对 `src/assets/processed/weapons/`，均为 132×48。

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `gatling.png` | 8132 | `e43e7714f1f3ba207d2d9f04fea1cac643463b5cb262d87494ebbe2092406f55` |
| `golden_m249.png` | 9037 | `80ebf354e4096e4704d3927834de3971bb344399c2fb0e28f173eab2c0a133e8` |
| `flamethrower.png` | 8456 | `03b9c4c9f197c0cae39547e4de26ca9623b179bf146e889350dec887372b8f10` |

## 复核

实测 Python 3.11.15、Pillow 12.3.0。以下命令只读归档与成品，写入新报告，不依赖本机候选、不访问网络；报告路径必须未使用。

```text
.venv/Scripts/python.exe scripts/audit-heavy-weapon-sources.py --source-dir src/assets/generated/heavy-weapons --report docs/execution/evidence/2026-11-09-content-first/heavy-sources-recheck-01.json
```

首轮复现见 `docs/execution/evidence/2026-11-09-content-first/heavy-sources-r01.json`；增加机器可读采用记录后再次复核的结果见同目录 `heavy-sources-r02.json` 及本目录 `REPRODUCTION.json`，其中记录来源、成品与工具链哈希。旧文档里的“原图未找到”是历史工作副本状态，不再是当前缺料项。素材许可与公开发布仍须权利人确认。
