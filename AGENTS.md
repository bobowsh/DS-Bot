# AGENTS.md

本文件给在本仓库里干活的 AI 编码代理看。人类贡献者请看 [CONTRIBUTING.md](CONTRIBUTING.md)，那里有同样的规矩，写得更细。

## 这个项目是什么

DS Bot 是一支由长期存在的 Bot 组成的团队，构建在 DeepSeek Harness（DSH）之上。它分两部分：

- `ds-bot/`：Bot 功能本身，写成 DSH 插件。这个插件在 DSH Desktop、DSH Web 和桌面应用里都能跑。
- `app/`：Windows、macOS、Linux 的桌面应用。它用自己锁定的 DSH 版本加载 `ds-bot` 插件，跑在自己的 profile 和自己的 `DSH_HOME` 里，并从用户的 DSH 导入已有团队。

Bot 团队：

- Every Bot is a long-lived identity with its own saved profile (instructions, model, thinking level, folder and permissions), not a separate DSH installation profile. Its work runs in DSH Sessions: its own chat, a separate one per group and background task, and fresh parts as needed; long context can also be condensed in place. Model Bots use DSH's agent loop and model service. Local-agent routes use the CLI's own tools, model access and context. Auxiliary calls use the model service outside the agent loop; DeepSeek OCR, TTS and ASR and web search/fetch also make direct service requests. Do not assume every request passes through DSH model routing.
- The team works together: Bots message each other, share group chats and can see what the other Bots are doing. Each Bot still runs on its own and does not disturb the others.
- Bots have clear, different roles. A Main Bot has the highest rights: it creates and changes other Bots. Other Bots can change themselves but not other Bots; only the user deletes Bots. There can be more than one Main Bot.
- Users customize each Bot (name, role label, instructions, model, character). Only the user changes Main Bot status.
- Behavior must be reliable: a Bot acts on evidence, stays inside its goal, and its results can be checked.

## 硬规矩

1. **基于 DSH 构建，绝不改它。** Bot 功能只用文档里有的插件 API。桌面应用只通过文档里的入口（`@deepseek-ai/dsh/profile-boot`、`dsh` 命令行）启动 DSH。绝不修改 DeepSeek Harness，也不要依赖 DSH 安装目录里的文件。DSH 里缺东西就停下来说清楚，不许用打补丁的方式绕过去。
2. **不许有密钥。** 绝不写入、打印或提交 API key、token、cookie 或 `DSH_HOME` 的内容。测试用假模型（`ds-bot/dev/mock-llm.mjs`），它不需要 key。
3. **允许复制其他产品的代码。** 当复制是最快且正确的做法时，可以复制代码（包括应用里自带的 DSH 宿主包）。界面相关的工作，优先调用宿主导出且可调用的组件，而不是复制一份——这样我们的界面能一直跟宿主一致，不会漂成仿制品；只复制宿主没有导出的东西。要写明复制的代码来自哪里：源码注释或 `NOTICE` 文件里的一条记录。要指名 DS Bot 连接的第三方产品（比如 Bot 运行的 agent 命令行），用该产品的官方 logo，并在 `NOTICE` 里列出它的来源和归属方。
4. **`client.js` 是生成物。** 改 `ds-bot/src/client/`，然后跑 `npm run build`，两个文件一起提交。绝不手改 `client.js`。
5. **不许动用户自己的 DSH 数据。** 桌面应用的数据在自己的 `DSH_HOME` 里；它的导入只读 `~/.dsh`，绝不往那里写。测试台的数据在 `.dsh-test-<name>/` 里。绝不让测试指向 `~/.dsh`、指向桌面应用的数据，或指向用户自己在跑的 DSH。

## 常用命令

Run in `ds-bot/`. The unit tests and the linter load the `@deepseek-ai/*` packages from `dev/harness/`, which `npm run harness` installs reproducibly from the committed `dev/harness/package-lock.json` at the DSH version in `dev/harness/package.json`. `DSH_HARNESS` points them at another install or at a DeepSeek Harness checkout instead. The test bench needs a checkout at `../deepseek-harness` (or `DSH_HARNESS`), at the DSH version in the README.

```sh
npm ci                                 # 仅构建工具（esbuild）
npm run harness                        # 一次：装测试和 linter 要用的 DSH 包
npm run build                          # src/client → client.js
npm test                               # 单元测试；client.js 过期也会失败
node scripts/build-client.mjs --check  # 检查 client.js 与 src/client 一致
npm run lint                           # oxlint
CONTEXT_WINDOW=100000 CHECK_RATIO=0.45 dev/bench.sh smoke 3096 8796 reset && node dev/smoke.mjs smoke 3096   # 冒烟测试
dev/bench.sh smoke 3096 8796 stop
```

`npm test`、`--check`、`npm run lint` 全过才算改完；CI 在每个 PR 上跑这三项。改了 `index.js` 或 `src/host/` 的，还要跑冒烟测试。每个测试台用空闲端口，结束时要停掉你自己起的每个测试台和进程。

### 打包桌面应用

`app/` 把 `ds-bot` 当 `file:` 依赖，npm 在安装时会把它**复制**进 `app/node_modules/ds-bot`：改 `ds-bot/` 永远不会更新那份副本。没重新安装就打出来的包，带的是旧插件，症状是打包后的应用能正常启动但缺少这次的改动。

- Start work from the latest `dev` on a branch named `fix/<issue>-<name>`, `feat/<issue>-<name>`, `docs/<name>` or `chore/<name>`. Never start a branch name with `dev/`. Open the pull request into `dev`, not `main`; only releases and hotfixes go into `main`.
- Bring a branch up to date with `scripts/merge-dev.sh`: it merges `origin/dev`, takes a conflicting `ds-bot/client.js` from dev and rebuilds it. Never rebase a pushed branch and never force-push.
- Fill in the pull request template. Link the issue with `Fixes #<number>`; a bug fix names the bug it fixes. Write the user-visible change in the Changelog field, and do not edit `CHANGELOG.md`.
- When opening a pull request as an AI agent:
  - Write `Agent: <Agent> (<Model>)` in the PR body (for example, `Agent: Antigravity (Gemini 4 Neon)` or `Agent: Claude Code (Claude Opus 5.5)`).
  - Always add the matching `agent/*` label (`agent/antigravity`, `agent/claude-code`, `agent/codex`, `agent/devin`, `agent/dsbot`, or `agent/other`).
  - If a target release version has been decided (for example `v0.3.9` or `v0.4.0`), attach the matching GitHub Milestone.
  - Still keep the human requester as the git commit author without `Co-authored-by`.
- When completing an independent review on a pull request:
  - Post a structured comment (or review) on the PR starting with:
    ```
    Review: approved | changes-requested | needs-decision
    Reviewer: <Agent> (<Model>) @ <short-sha>
    ```
  - Immediately set the mutually-exclusive `review/*` label (`review/approved`, `review/changes-requested`, `review/needs-decision`, or `review/re-review`) and add the matching `reviewed-by/*` label (`reviewed-by/antigravity`, `reviewed-by/claude-code`, `reviewed-by/codex`, `reviewed-by/devin`, `reviewed-by/dsbot`, or `reviewed-by/other`).
  - When new commits are pushed after `review/approved` or `review/changes-requested`, switch the review status label to `review/re-review` and remove stale `reviewed-by/*` labels until re-reviewed (also automated by `.github/workflows/pr-triage-labels.yml` once on the default branch).
- Do not start work on an issue or pull request with the `maintainer` label; it waits for the maintainer. Do not take an issue that someone else is assigned to.
- Before you change behavior, read the design for it in `docs/plans/` (and `docs/vision.md`); for interface work also `docs/design/ui-standard.md`. A change to a decided design needs the maintainer; a new large feature adds its design note to the same pull request.
- Do not close an issue without evidence: the pull request or commit that fixed it, the issue it duplicates, or the reason it will not be fixed.
- To triage issues, follow [.agents/skills/issue-triage/SKILL.md](.agents/skills/issue-triage/SKILL.md).
- To record a demonstration GIF for an interface change, follow [.agents/skills/record-browser-gif/SKILL.md](.agents/skills/record-browser-gif/SKILL.md).

```sh
npm ci                                                                          # 把 ds-bot/ 重新复制进 node_modules
node -e "console.log(require('./node_modules/ds-bot/package.json').version)"     # 必须等于 ds-bot/package.json 里的版本
```

绝不许用 `npm install --legacy-peer-deps` 来绕过这件事：它会重新解析整棵依赖树，把 `@electron/windows-sign` 和 `electron-winstaller` 甩掉，打包直接坏掉。完整发布流程见 [docs/dev/release-checklist.md](docs/dev/release-checklist.md)。

## 分支、PR 与 issue

完整流程在 [CONTRIBUTING.md](CONTRIBUTING.md#how-we-work)。代理必须遵守的部分：

- 从最新的 `master` 拉分支，分支名用 `fix/<issue>-<名字>`、`feat/<issue>-<名字>`、`docs/<名字>` 或 `chore/<名字>`。分支名绝不以 `dev/` 开头。PR 一律开向 `master`（它是本仓库的默认分支）；只有发版和热修才进 `main`。
- **任何人都不许直接在 `master` 上提交**，必须走分支 + PR。合并权在项目所有者，代理只开 PR，不合并。
- 分支落后就先合并 `master` 对齐最新基线，别在旧基线上开 PR。绝不 rebase 已推送的分支，绝不 force-push。
- 填好 PR 模板。用 `Fixes #<编号>` 关联 issue；修 bug 的要说清修的是哪个 bug。用户能感知的改动写在 Changelog 栏，不要直接改 `CHANGELOG.md`。
- **开 issue 之前先写方案文档。** 在 `docs/plans/YYYY-MM-DD-<短名>.md` 写清与用户对齐过的需求和初步设计：
  要解决什么、边界所在、怎么做、验收标准、已拍板的决策与理由、还没定的开放问题。
  然后在 issue 正文里链接这份文档，文档里反向写 `Refs #N`，并随分支一起提交进 PR。
  需求还没对齐就先对齐，不要一边猜一边开工。
- 一个 PR 只做一件事：只含本通道或本 issue 的改动，不夹带别的活。发现夹带要拆开。
- PR 正文要写全：改了什么、**验收证据（真实的命令输出与数字）**、Changelog、与 issue 的关联。证据只贴真实输出，不写「应该可以」；测试数字、lint、`--check` 三项都要有。跑不了的要说清为什么、卡在哪一步。
- 没做完的必须如实标注：用 `BLOCKED` / `skip` / 「未验证」写清，并说明解除条件。绝不许把 skip 当通过，把预跑当正式验收。每次追加提交后同步更新 PR 正文，别让正文里的数字停在旧口径。
- 带 `maintainer` 标签的 issue 或 PR 不要开工，它们等维护者处理。已经被别人认领的 issue 不要抢。
- 改动行为之前，先读 `docs/plans/` 里对应的设计（还有 `docs/vision.md`）；界面相关的还要读 `docs/design/ui-standard.md`。改动已经定下来的设计需要维护者同意；新的大功能要把设计说明放进同一个 PR。
- 不要在没有证据的情况下关闭 issue：合入的 PR 或提交、它重复的那个 issue，或者不修的原因，三者之一必须写清楚。
- 给 issue 分诊，按 [.agents/skills/issue-triage/SKILL.md](.agents/skills/issue-triage/SKILL.md) 做。
- 给界面改动录演示 GIF，按 [.agents/skills/record-browser-gif/SKILL.md](.agents/skills/record-browser-gif/SKILL.md) 做。

## 目录结构

- `ds-bot/index.js` 和 `ds-bot/src/host/`：服务端（花名册与存储、工具、轮次与投递、群、对话分段与搜索索引、图片、浏览器桥、`api/bot` 通道）。
- `ds-bot/src/client/`：浏览器端（侧栏、聊天、面板、主题、形象、Bot 浏览器面板）。
- `ds-bot/web-search.js`：`auto` 网页搜索提供方，与 Bot 团队代码无关。
- `ds-bot/test/`：单元测试与测试数据。`ds-bot/dev/`：测试用的 DSH 包（`harness/`）、假模型、测试台、冒烟测试、形象生成器、Linux 下的 Desktop 脚本。
- `app/`：桌面应用（Electron 主进程与窗口、首次启动与导入、安装器与更新）。

## 代码风格

- 跟着你改动周围的代码写。函数保持小，名字保持朴素。
- 只有当代码本身看不出原因时才写注释：隐藏的约束、不变式、绕行方案。不要描述代码在做什么。
- **提交信息用中文**（团队以中文工作）：主题行用祈使句，原因写进正文。提交保持小。代码里的标识符、API 名和文件名仍用英文。
- 提这个改动的人就是提交作者。不要把 AI 工具或 bot 设为作者或提交者，也不要给它们加 `Co-authored-by` 行。
- 插件里给用户看的文案用英文。改其中一个时，README 和 README.zh.md 要同步更新。
