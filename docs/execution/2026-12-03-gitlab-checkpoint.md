# 2026-12-03 GitLab 基线提交

用户明确要求先提交代码到 GitLab，再继续难度计划。

- 已提交并推送：`48e46ddbaea913a63c8ef81b7a3a650b2a275b23`，标题“fix: 恢复标准构建并归档完整战役验收与难度基线”。
- 远端：gitlab，项目 root/exterminatezombies，main 分支；GitLab API 已核对 commit.id。原远端为 6da0518，正常快进推进，连同先前本地 c7bc15f／b4b6545 一并到达远端。没有强推，未推送 GitHub origin。
- 提交前验证：74 文件／1333 Vitest，89 Node，类型检查均通过，记录见 [commands.json](evidence/2026-12-03-gitlab-checkpoint/commands.json)。
- 包含工程依赖／构建修复、字距及档案布局修复、验收脚本、完整自然战役与通道证据、难度分析。共815个变更文件，含90张选定终局／续战／已审阅截图。
- 1757张重复过程PNG保留本地，未删除；所有文本结果、采样、输入与源码快照及关键图片已入库。未入库图片的路径、字节数与SHA-256见 [evidence-selection.json](evidence/2026-12-03-gitlab-checkpoint/evidence-selection.json)。
- 代码／常规文档差异空白检查通过；原始证据中的CRLF与失败测试输出空白原样保留，避免修改采样与源码快照指纹。

GitLab初次不可达，检查发现其IP属于本机VMware NAT网段，DHCP租约MAC与Ubuntu Desktop虚拟机一致，且没有运行中的虚拟机。使用vmrun nogui启动该机后8080端口恢复；随后git fetch与push成功，没有修改GitLab配置。虚拟机作为GitLab服务保留运行。

后续导航、嵌墙恢复、武器对照等工作在此基线之后，独立记录于 [战役导航](2026-12-03-campaign-navigation.md)。不能将48e46dd描述成包含后续未提交改动。
