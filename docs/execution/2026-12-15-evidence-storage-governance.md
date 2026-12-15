# 2026-12-15 仓库证据资产只读治理工具执行文档

## 1. 目标

针对 `main-goal.md` §3.4 长期挂起的大体积证据治理决策（`docs/execution/evidence/` 含数千张过程 PNG、约 1.1 GB），提供一个**严格只读、可复现、可单测**的证据分类盘点与归档清单生成工具 `scripts/audit-evidence-storage.mjs`：

1. **按证据批次目录拆解体积构成**：区分「结构化结论与日志（`.json`/`.jsonl`/`.txt`/`.md`/`.mjs`）」「关键结论截图（`*-result.png` / `contact-sheet.png` / `boot-menu.png` / `*-after.png` / `*-before.png` / `*failure*.png` 等）」「过程高频截图（`*-stage-*.png` / `*-objectives-*.png` 等）」。
2. **量化方案①预期减重收益**：无需动手删文件或重写历史，即可精确算出若将过程高频 PNG 移至仓外归档后预计可释放的磁盘字节数与文件数，并支持导出带 SHA-256 的只读归档清单供用户审阅决策。
3. **绝对只读安全约束**：脚本绝不执行 `unlink` / `rm` / `git filter-repo`，不会删除任何仓库证据或修改 Git 历史。

---

## 2. 范围

- 新增 `scripts/audit-evidence-storage.mjs`（可编程导出纯函数 + CLI 入口）。
- 新增独立 Node 单测 `tests/audit-evidence-storage.test.mjs`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

---

## 3. 验证方式

- 本轮完成静态审阅与边界检查；新增 Node 测试已并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md) `T-03`（不于当前本机执行命令）。
