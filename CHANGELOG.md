# 开发日志

本文件记录用户可见的变化和验证结果。

## 0.1.3

- 适配 DSH `0.3.0-rc.4`：权限面板支持 `dsh-cua` 和 `dsh-atomic-write` 的 `0.3.0-rc.4`，并保留对 `0.3.0-rc.3` 的支持。拒绝混用两个版本或使用其他版本。
- `npm test` 新增不兼容和版本不一致的断言，并分别在 `0.3.0-rc.4` 和 `0.3.0-rc.3` 的包上通过。中英文 README 和两版 Skill 的上游文档链接已更新到 `dsh-v0.3.0-rc.4` 标签。

## 0.1.2

- Desktop 权限界面和入口随 OpenCode 界面语言切换，TUI 随终端或 Windows 界面语言选择。简体中文和英文均覆盖操作、确认和常见错误提示。
- 已验证 v0.1.2 兼容 OpenCode v2.6.4：Desktop 的插件加载、命令面板入口、权限面板和开关写入，以及 TUI 的 `/dsh-cua` 权限列表和取消授权均正常。界面写入使用临时权限库。

## 0.1.1

- 中英文 README 新增三张脱敏截图，展示深色模式下的 Desktop 入口、Desktop 权限面板和 TUI 权限列表。
- 将临时截图目录 `temp/` 加入 Git 忽略规则。

## 0.1.0

### 发布与安装

- 插件源码通过 GitHub 分发。中英文 README 补充了 OpenCode 从 GitHub 安装、固定 Git 版本和加载本地源码目录的方式，以及单独连接 dsh-cua MCP 的步骤。

### Desktop 权限面板

- 在 Windows OpenCode Desktop 左栏底部加入光标入口「自动电脑操作」，并提供命令面板入口。
- 将应用授权按「会话允许」和「始终允许」分组，保留拒绝和待询问记录的操作。调整弹窗顶部留白和刷新区的间距。
- 从 `cua-mcp` profile 读取权限。写入复用 DSH 的文件锁和原子替换，按提供方属性合并同一应用的别名，拒绝基于旧状态提交的并发写入。

### TUI 权限面板

- 加入 `/dsh-cua` 和命令面板入口，复用 Desktop 权限库。支持刷新、始终允许、取消授权和再次询问。
- 在 Windows 上用 OpenCode v2.6.3 的真实 TUI 验证了命令、分组和授权操作，写入使用临时权限库。也在另一个本地工作区验证了加载。

### 插件命名与 Skill

- 将插件 ID 和包名由 `opencode-dsh-cua-permissions` 改为 `opencode-dsh-cua`。Desktop 更新后可能要求重新启用插件。
- 将原先的独立 `dsh-cua` Skill 移入插件包，由服务端入口注册。Skill 保持 `@dsh-cua` 用法，并以公开的 DSH 文档作为查阅入口。
- 在不同本地工作区验证了新插件 ID 和包内 Skill 的发现。
- 内置英文和简体中文 Skill。服务端每次只注册一版，沿用 `@dsh-cua`。可通过 `skillLanguage` 显式选择，默认按服务端系统语言判断。
