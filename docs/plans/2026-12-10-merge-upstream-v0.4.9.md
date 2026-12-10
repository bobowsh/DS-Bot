# 合并上游 DS Bot v0.4.9 到 LinkHarness

日期：2026-12-10
状态：进行中

## 要解决什么

LinkHarness 的桌面应用 fork 自 Fei2411/DS-Bot，基线是 v0.4.7。上游之后发布了 v0.4.8（12-08，831 个提交）和 v0.4.9（12-09，热修 v0.4.8 的暂停卡片问题）两个稳定版。本次目标：把上游 v0.4.9 合并进我们的 fork，拿到上游的新功能与修复，同时保住 LinkHarness 的定制。

## 边界

- 只合到 **v0.4.9 稳定版**，不追 v0.4.10-alpha（alpha 还在调 provider，不进主线）。
- 上游的通用组件/修复直接用；我们自己的 6 类定制按主题在新骨架上重新落地，不丢。
- 不改 DSH、不改宿主任意内部文件（仓库硬规矩）。
- 不重启用户的 DSH / 桌面应用；需要重启生效的，做完汇报让用户自己重启。

## 冲突面盘点（以 v0.4.7 为共同祖先，三方 merge-tree 实测）

- 上游 v0.4.7→v0.4.9：690 文件，+152983/−20112 行。
- 我们 fork：88 文件。
- 双方都改：29 文件；其中真正有文本冲突的只有 10 个（除生成物 client.js 外 9 个小块）。
- 上游新增 186 文件自动进入；上游删除 2 文件（.github/workflows/nightly-release.yml、ds-bot/src/client/work-pause-card.js）。

真冲突文件：ds-bot/client.js（生成物，重建）、app/src/update-prefs.mjs、ds-bot/index.js、ds-bot/src/client/sidebar.js、ds-bot/src/host/tools.js、app/package.json、app/package-lock.json、locales de/es/fr/ja/ko。

自动合并但上游大改、需语义回归：app/src/main.mjs(+341)、app/src/host.mjs(+366)、app/ui/src/composer-area.js(+393)、ds-bot/src/host/tools.js(+210)、ds-bot/src/host/channel.js(+173)、app/ui/src/team.js(+151)。

## 要保住的 6 类定制

1. 品牌 LinkHarness：productName / appId / name / 用户可见文案 / locales。
2. 打包与数据目录：factory.manifest、data.7z 安装提速、installer.nsh、asar 源码核对、输出目录外置。
3. 自动更新默认关闭：只当信使，不自动下载/安装（对上游新增 Stable/Alpha 通道重新实现）。
4. 输入框：截图按钮 + git 分支 chip（对上游 ViewCard/Dynamic Island 与 composer-slot 守卫重新挂载）。
5. 编码 / writeBytes：非 UTF-8 读写、影子 read（tools.js/channel.js）。
6. 经典界面 /classic/：整窗切换（对上游桌面前端 parity sweep 重接）。

另：此前"移植上游"的 read_own_chat 结构化归档、会话损坏隔离、群共享 provider 并发等修复，v0.4.8 已原生，合并后删除重复移植。

## 怎么做

1. 从 origin/dev 开分支 chore/merge-upstream-v0.4.9，在独立 worktree 操作。
2. git merge v0.4.9，逐个解 10 个真冲突文件。
3. npm ci / npm run build 重建 client.js（绝不手改）。
4. 按 6 类定制逐条回填并回归；删除已原生的重复移植。
5. 跑 npm test、npm run lint、node scripts/build-client.mjs --check；改了 host/index 再跑冒烟。
6. 打包侧：app npm ci + version 核对，确认 data.7z / asar 校验脚本仍成立。
7. 提交（中文祈使句），推分支，开 PR 到 dev，正文写全验收证据。

## 验收标准

- npm test / npm run lint / build-client --check 全过，贴真实输出。
- 六类定制逐项可复核：品牌名、自动更新默认关、截图按钮与分支 chip 出现在输入框、编码读写可用、经典界面可切换、打包产物含 data.7z 且 asar 校验通过。
- 合并提交只含本通道改动，不夹带无关内容。
- 不重启用户 DSH；重启由用户执行。

## 已拍板决策

- 用户 2026-12-10 拍板：走「合到 v0.4.9 稳定版」路线（放弃只 cherry-pick 修复 / 只做冒烟两个更保守选项）。

## 开放问题

- 经典界面是否继续长期维护，还是逐步收敛到上游界面？
- 上游 Stable/Alpha 双通道要不要开放给用户选择？
