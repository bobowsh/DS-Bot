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
| `actions/setup-node` | 用 runner 自带的 node，脚本里先断言 ≥ 22.22.0（openwiki 的 engines 要求） |
| `actions/cache` | 不缓存；openwiki 每次装一次 |
| `actions/upload-artifact` | 产物直接 `git commit` + `git push` 回仓库 |

## 模型走内网网关，不接公网

网关参数是**实测确认**的（不是照文档猜）：

```
Base URL : http://192.168.1.102:8326/v1      OpenAI 兼容
模型      : deepseek-v4.1-flash
```

`/v1/models` 与 `/v1/chat/completions` 均返回 HTTP 200 且模型真的回复。

### 环境变量名（这一节最容易踩坑）

openwiki **不认** `OPENWIKI_API_KEY` / `OPENWIKI_BASE_URL`。它实际读的是：

| 变量 | 值 | 说明 |
|---|---|---|
| `OPENWIKI_PROVIDER` | `openai-compatible` | 选 OpenAI 兼容 provider |
| `OPENAI_COMPATIBLE_BASE_URL` | `http://192.168.1.102:8326/v1` | 网关根 |
| `OPENAI_COMPATIBLE_API_KEY` | 裸 key | 见下面的 Bearer 坑 |
| `OPENWIKI_MODEL_ID` | `deepseek-v4.1-flash` | 模型 id |

这几个名字是从 openwiki 的 `dist/config/constants.js` 里核出来的（`OPENWIKI_MODEL_ID_ENV_KEY`
= `"OPENWIKI_MODEL_ID"` 等），不是猜的。

### Bearer 前缀的坑

团队 secret 里存的那个 key **自带 `Bearer ` 前缀**（存的是完整 `Bearer xxx`）。
如果直接拼 `Authorization: Bearer ${key}`，会变成 `Bearer Bearer xxx` → 401。

所以：**存 secret 时剥掉前缀只存裸 key**，workflow 里自己加 `Bearer`。
工作流里还做了兜底（`${KEY#Bearer }` / 正则剥前缀），两种存法都不会挂。
「检查模型配置」那步会打印 `key looks prefixed: yes/no`，一眼能看出存的是什么形态。

## 配置 secret

三个都要配（GitHub Secrets 与 Gitea Secrets 同名）：

| 名字 | 值 |
|---|---|
| `OPENAI_COMPATIBLE_API_KEY` | 裸 key（无 `Bearer `） |
| `OPENAI_COMPATIBLE_BASE_URL` | `http://192.168.1.102:8326/v1` |
| `OPENWIKI_MODEL_ID` | `deepseek-v4.1-flash` |

可选仓库变量 `NPM_REGISTRY`：设了就用它装 openwiki（内网镜像）。

**GitHub**：Settings → Secrets and variables → Actions。
**Gitea**：仓库 → 设置 → Actions → Secrets。

缺任何一个时工作流**不会失败**，打印缺哪几个然后干净退出（`configured=false`）。

## 怎么触发

- **手动**：Actions 页面选 `OpenWiki` → Run workflow，三个输入：
  - `mode`：`update`（默认，增量）或 `init`（首次全量）
  - `language`：默认 `zh`
  - `dry_run`：只验网关和打印命令，不生成（省时间，不烧模型）
- **定时**：每周一 19:00 UTC（周二 03:00 北京时间）自动 `update`

首次启用建议：先 `dry_run=true` 确认网关通，再 `mode=init` 跑一次全量，之后交给定时。

## 工作流做的事

1. 断言 node ≥ 22.22.0
2. 检查三个 secret 是否齐全
3. **实测网关**：发一次最小 chat completion（`/v1/chat/completions`）——
   这一步能同时验证 key 和网络，比只看 `/v1/models` 有用（`/models` 不需要鉴权，
   光看它会误判成"通了"）
4. 装 `openwiki@0.9.0`
5. `openwiki run --print --language <lang> --<mode>` 生成
   （`--print` 是关键：openwiki 是 Ink 的 TUI，无 TTY 会崩 `Raw mode is not supported`）
6. 有变化才 commit（无变化跳过），推回触发时的分支

提交身份是 `openwiki-bot <openwiki-bot@users.noreply.github.com>`。

## 产物位置

openwiki 默认写到仓库根的 **`openwiki/`** 目录（旧版本用 `wiki/`）。
工作流两个都认，取实际存在的那个。

## 内网 runner 的网络前提（已实测）

Gitea runner 跑在 NAS 的容器里（`gitea-runner-1`，网络 `gitea_default`，
IP `172.22.0.2`）。**容器能直接访问网关**：

```
$ docker exec gitea-runner-1 nc -z -w 5 192.168.1.102 8326
192.168.1.102:8326 OPEN          ← runner 容器直连成功
```

所以 base URL 直接用 `192.168.1.102:8326` 即可，**不需要** `host.docker.internal`
（那个地址在容器里解析不了，实测 `bad address`）也不需要 NAS 宿主 IP。

## 已知限制

- 逐页生成，每页一次模型请求；首次 `init` 全量可能较久（工作流超时 45 分钟）。
- 生成的 wiki 会进版本库，首次 `init` 后请人工过一遍再合。
- openwiki 0.9.0 对 langchain 的 tool-call 格式有升级提示（`New LangChain packages are available...`），
  是提示不是错误，不影响生成。
