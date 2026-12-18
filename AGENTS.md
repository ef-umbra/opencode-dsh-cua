# 项目开发约定

`opencode-dsh-cua` 为 OpenCode V2 提供 Windows 上的 dsh-cua 应用权限界面，并注册 Agent 使用的 `dsh-cua` Skill。安装、配置和日常使用见 [README](README.md)。

## 找到改动入口

| 改动 | 入口 |
| --- | --- |
| Desktop 左栏、权限弹窗与图标 | `gui/init.js`、`gui/plugin.toml`、`gui/icons/` |
| TUI 命令面板、`/dsh-cua` 与权限列表 | `tui.mjs` |
| 两个界面共用的权限读写 | `gui/permissions.js` |
| Skill 注册、正文和包入口 | `server.mjs`、`skills/dsh-cua/`、`package.json` |

## 实现约束

- Desktop 的 `gui/` 由 OpenCode 的 GUI 宿主加载，使用 CommonJS。`server.mjs` 和 `tui.mjs` 分别运行在 OpenCode Server 和 TUI，使用 ESM。改 GUI 时按 `gui/plugin.toml` 声明的契约核对组件和插槽。当前入口用 `sidebar.footer`。要改变位置，先确认目标版本提供的插槽。
- 让 Desktop 和 TUI 调用同一个权限实现。Desktop 将 `managePermissions` 的函数体交给本机 Node.js 执行，因此它的依赖需要留在函数内部。保持包名、服务端 ID、GUI ID 和 TUI ID 一致。`dsh-cua` 同时是当前 Skill ID 和 TUI 斜杠命令名，它们有各自的注册入口。
- 权限读写以 MCP 实际使用的 `DSH_HOME` 和 `cua-mcp` profile 为准。修改存储逻辑时，核对 dsh-cua 当前支持版本的记录格式和锁顺序。写入前重新核对应用分组与版本，按现有顺序取得应用锁和 profile 锁，并原子写入。取消授权要让旧句柄失效。「再次询问」只清除拒绝，由用户审批下一次请求。
- 修改 Skill 操作规则时，同步 `skills/dsh-cua/SKILL.md` 和 `skills/dsh-cua/SKILL.en.md`，保留 `server.mjs` 读取的 `name` 和单行 `description` frontmatter。引用随包可用的相对文件或公开文档。两种语言共用同一个 Skill ID，由服务端选择一版注册。

## 验证与文档

- 运行 `npm test`。测试通过独立的临时权限库验证读写、别名分组和并发。自定义 DSH 安装位置时，设置 `DSH_TEST_PACKAGE_DIR`。界面验收使用测试权限库执行写入，避免更改日常使用的授权决定。
- 插件源码仅通过 GitHub 发布。发版前，从待发布的 Git 标签安装插件，再用 `opencode plugin list`、`opencode api skill.list` 核对插件和 Skill。修改导出、插件 ID 或 Skill 时，用本地检出目录执行同样的检查。改动交互时，在对应客户端验证入口和结果。
- 修改任一 README 时，在同一次改动中同步更新 [中文 README](README.md) 和 [英文 README](README.en.md)。提交前核对两版的安装与用法、配置示例、兼容范围、许可证、致谢及相关链接是否一致。
- 用户可见的功能、兼容范围或配置发生变化时，同时更新 [开发日志](CHANGELOG.md)。
