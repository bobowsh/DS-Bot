# 自动生成 wiki（openwiki）

用 [openwiki](https://www.npmjs.com/package/openwiki)（langchain-ai 的 CLI，基于 DeepAgents）
给本仓库生成并维护 wiki。同一份工作流文件放在两个位置，内容逐字节一致：

- `.github/workflows/openwiki.yml` —— GitHub Actions
- `.gitea/workflows/openwiki.yml` —— 内网 Gitea 的 runner

## 为什么不用现成的 Action

用户要求面向内网可用。`actions/checkout`、`actions/setup-node`、`actions/cache`、
`actions/upload-artifact` 这些在内网 Gitea runner 上拉不到，一旦依赖就整条流水线不可用。

所以这两个工作流**一个 `uses:` 都没有**，全靠 runner 自带的 shell、git 和 node：

| 通常做法 | 这里怎么做 |
|---|---|
| `actions/checkout` | runner 已经把仓库放在 `$GITHUB_WORKSPACE`，直接 `cd` 过去 |
| `actions/setup-node` | 用 runner 自带的 node，脚本里先检查版本是否 ≥ 22.22.0 |
| `actions/cache` | 不缓存；openwiki 只装一次（约 2.3MB + 依赖） |
| `actions/upload-artifact` | 产物直接 `git commit` + `git push` 回仓库 |

## 配置 key

工作流需要仓库 Secret：**`OPENWIKI_API_KEY`**（必填）。

可选 Secret：

- `OPENWIKI_BASE_URL` —— 指向 OpenAI 兼容的内网网关（比如公司模型网关）。不填则用 openwiki 默认端点的模型。
- `OPENWIKI_MODEL` —— 指定模型 id。

可选仓库变量：`NPM_REGISTRY` —— 内网 npm 镜像地址。设置后 `npm install -g openwiki` 走它；
不设置则用 npm 默认源（内网可能装不上，这时要配）。

**GitHub**：Settings → Secrets and variables → Actions → New repository secret。
**Gitea**：仓库 → 设置 → Actions → Secrets。

没配 key 时工作流**不会失败**，而是打印一段说明并跳过（`configured=false`），
避免每个 push 都红一次。

## 怎么触发

- **手动**：Actions 页面选 `OpenWiki` → Run workflow。有三个输入：
  - `mode`：`update`（默认，增量刷新）或 `init`（首次全量构建）
  - `language`：输出语言（默认 `en`，可填 `zh`）
  - `dry_run`：`true` 时只打印将要执行的命令，不调模型（用来确认参数，不花钱）
- **定时**：每周一 19:00 UTC（周二 03:00 北京时间）自动 `update`。

首次启用建议：先 `dry_run=true` 确认命令，再 `mode=init` 跑一次全量，之后交给定时任务。

## 产物

openwiki 把生成的 wiki 写到仓库根的 `wiki/` 目录，工作流随后：

1. `git add wiki`
2. 没有变化就跳过（不会产生空提交）
3. 有变化就 `git commit -m "docs(wiki): refresh generated wiki"` 并推回**触发时的分支**
   （`GITHUB_REF_NAME`，默认 `dev`）

提交身份是 `openwiki-bot <openwiki-bot@users.noreply.github.com>`，
与人工提交区分得开。

## 两个必须知道的前提

**1. 无 TTY 也能跑（已验证）**

openwiki 是 Ink 写的交互式 TUI，直接在无 TTY 的管道里跑会崩（`Raw mode is not supported`）。
但它支持非交互模式：`openwiki run --print ...` 在 `stdin` 非 TTY 时会走纯文本渲染路径。
工作流里统一带 `--print`。

本机实测（无 TTY、`CI=1`）：

```
$ npx --yes openwiki@0.9.0 run --init --print
401 This API key has expired...
How to fix
Your provider rejected the credentials for this run.
1. Re-enter your key: re-run openwiki --init, or edit ~/.openwiki/.env.
```

——它**真的走到了模型调用**，只是本机残留的 `~/.openwiki/.env` 里是过期 key 才 401。
这说明参数链路是通的，剩下只取决于 key 和网络。

**2. runner 必须能访问模型端点**

这是真正的内网限制：openwiki 需要调用 LLM API。

- 如果内网 runner **能出网**（或经代理出网）→ 配 `OPENWIKI_API_KEY` 即可，什么都不用改。
- 如果内网 runner **不能出网** → 必须把 `OPENWIKI_BASE_URL` 指向一个内网可达的
  OpenAI 兼容网关，并把 `OPENWIKI_MODEL` 设成该网关提供的模型 id。

**这一项我无法替你验证**：本机没有内网 runner 的访问上下文，也没有可用的 key。
如果跑起来报连接超时/ENOTFOUND，就是 runner 出不了网，按上面第二条配网关。

## 与现有 workflow 的关系

现有 8 个工作流（`test.yml`、`package.yml` 等）大量使用第三方 Action，**它们在内网 Gitea
上跑不了**，只在 GitHub 上有效。本工作流是唯一一处刻意做到"零 Action"的，
可以两边通用。如果以后要把其他工作流也内网化，照这个文件的写法改。

## 已知限制

- openwiki 生成的 wiki 质量取决于模型能力，首次全量可能耗时较长（工作流超时设 45 分钟）。
- 每次 `update` 都会读整个仓库，大仓库会慢；本仓库目前规模可接受。
- 生成的 `wiki/` 会进入版本库，首次 `init` 后请人工过一遍再合，避免把噪声内容长期留在历史里。
