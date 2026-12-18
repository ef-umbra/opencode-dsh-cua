# opencode-dsh-cua

[English](README.en.md) · [开发日志](CHANGELOG.md) · [MIT 许可证](LICENSE)

在 OpenCode Desktop 和 TUI 中查看、撤销或重新允许 dsh-cua 的应用访问权限。插件也会注册 `dsh-cua` Skill，供 Agent 通过已配置的 MCP 观察和操作桌面应用。

## 安装

权限面板支持 Windows、OpenCode V2 和 dsh-cua 的默认 JSON 权限库。当前插件版本 v0.1.3 兼容 OpenCode v2.6.4（已在 Desktop 和 TUI 验证），并支持 dsh-cua `0.3.0-rc.3` 和 `0.3.0-rc.4`。Desktop 需要 GUI 插件契约 1.21 或更新的 1.x 版本。默认使用 PATH 中的 Node.js 和通过 npm 安装的 `@deepseek-ai/dsh`。

### 安装 OpenCode 插件

插件源码通过 GitHub 分发。运行以下命令安装插件。

```sh
opencode plugin add github:ef-umbra/opencode-dsh-cua
```

命令会安装插件，并将它加入 OpenCode 的全局配置。也可以把 `"github:ef-umbra/opencode-dsh-cua"` 加入 `~/.config/opencode/opencode.jsonc` 已有的 `plugins` 数组。要固定版本，在仓库地址末尾加上 `#` 和已存在的 Git 标签或完整提交哈希。 [OpenCode 插件安装文档](https://opencode.ai/docs/plugins#manage)

如果已经从 GitHub 克隆仓库或解压源码，可以改用源码根目录的绝对路径作为 `plugins` 条目，例如 `"C:/path/to/opencode-dsh-cua"`。目录中应有 `package.json`。全局条目会加载 Desktop、TUI 和 Skill，切换本地工作区后仍可用。

### 连接 dsh-cua MCP

在 OpenCode 的全局配置中连接 `dsh --profile cua-mcp`。将下面的 `mcp.servers.dsh-cua` 条目合并到现有配置中。`DSH_CUA_CONSENT=elicit` 会让需要新授权的请求弹出审批。 [DSH CUA MCP 官方文档](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/computer-use/cua-mcp/README.zh.md)

```json
{
  "mcp": {
    "servers": {
      "dsh-cua": {
        "type": "local",
        "command": ["cmd", "/c", "dsh", "--profile", "cua-mcp"],
        "codemode": false,
        "protocol": "legacy",
        "timeout": { "startup": 120000 },
        "environment": { "DSH_CUA_CONSENT": "elicit" }
      }
    }
  }
}
```

运行 `opencode plugin list` 确认插件 ID 为 `opencode-dsh-cua`，再用 `opencode mcp list` 确认 `dsh-cua` 已连接。Desktop 首次加载时，按界面提示启用插件并确认 `process` 权限。

### 插件选项

需要自定义插件时，用对象形式填写现有的 `plugins` 条目。例如，`{ "package": "github:ef-umbra/opencode-dsh-cua", "options": { "skillLanguage": "en" } }` 会注册英文版 Skill。本地安装也可以在 `package` 中填写源码目录。

| 选项 | 含义 |
| --- | --- |
| `dshHome` | 与 dsh-cua MCP 进程实际使用的 `DSH_HOME` 一致。默认使用环境变量 `DSH_HOME`，未设置时使用 `~/.dsh`。 |
| `dshPackageDir` | 实际安装的 `@deepseek-ai/dsh` 包目录。默认从 Windows npm 全局安装位置查找。 |
| `nodePath` | `node.exe` 的绝对路径。默认从 PATH 查找 `node`。 |
| `skillLanguage` | `zh-CN` 注册简体中文，`en` 注册英文。默认 `auto`，OpenCode 服务端的系统语言为中文时用简体中文，其余语言用英文。远程使用时可显式指定。 |

## 使用

插件界面提供简体中文和英文。Desktop 跟随 OpenCode 的界面语言，选择跟随系统时由 OpenCode 读取系统设置。TUI 在启动时依次读取 `LC_ALL`、`LC_MESSAGES`、`LANG`，都未设置时读取 Windows 界面语言。中文环境显示简体中文，其余语言显示英文。`skillLanguage` 控制 Agent 使用的 Skill 语言。

- **Desktop**　在左栏底部点击光标图标「自动电脑操作」，或在命令面板搜索「自动电脑操作 · 应用权限」。
- **TUI**　输入 `/dsh-cua`，或在命令面板搜索同名命令。用方向键选择应用，按 Enter 查看操作，按 Esc 返回。「刷新」会重新读取权限库。
- **Agent**　在提示词里输入 `@dsh-cua` 显式加载当前语言的操作 Skill（[简体中文](skills/dsh-cua/SKILL.md) / [English](skills/dsh-cua/SKILL.en.md)）。Agent 遇到桌面操作任务时也可以加载它。实际桌面操作由已连接的 dsh-cua MCP 执行。

Desktop 和 TUI 使用同一份本机 `cua-mcp` 权限库。「会话允许」和「始终允许」分别显示，拒绝和待询问记录列在下方。会话授权记录可能来自已经结束的 MCP 连接。

| 操作 | 效果 |
| --- | --- |
| 始终允许 | 保存此应用的长期授权，供同一 profile 的后续 MCP 连接使用。 |
| 取消授权 | 撤销长期和会话授权，并保存拒绝。已开始的原生操作可以完成，之后旧句柄会失效。 |
| 再次询问 | 清除拒绝。使用 `elicit` 时，下次请求由用户审批。应用只有拒绝记录时，清除后暂时从列表消失。 |

## 界面截图

### Desktop

在新建会话页，点击红框标出的左栏底部「自动电脑操作」入口。

![OpenCode Desktop 深色模式下的「自动电脑操作」入口，已用红框和箭头标出](docs/images/desktop-entry.png)

权限面板按授权状态列出应用。用右侧开关授予长期访问权限或撤销授权，用「刷新」重新读取权限库。图中应用名称为脱敏示例。

![Desktop 权限面板，显示「会话允许」「始终允许」和「其他授权状态」](docs/images/desktop-permissions.png)

### TUI

输入 `/dsh-cua` 打开权限列表。可搜索应用，再按 Enter 查看所选应用的操作。图中应用名称为脱敏示例。

![TUI 权限列表，显示搜索框、示例应用和授权状态](docs/images/tui-permissions.png)

## 开发与验证

运行 `npm test`。测试使用独立的临时权限库，覆盖应用别名分组、授权切换、再次询问、并发写入和不兼容的存储版本。若 DSH 安装在自定义目录，将 `DSH_TEST_PACKAGE_DIR` 指向该包目录。贡献代码前可查看 [项目开发约定](AGENTS.md)。

## 致谢

- 感谢 **DeepSeek Harness（DSH）** 团队及贡献者提供 Harness 和 `cua-mcp` profile，让 OpenCode 可以通过 MCP 接入桌面操作。左栏光标图标改编自 DSH 的 `cursor-outline`，其版权与 MIT 许可声明随本项目保留。 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [图标源码](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-primitives/src/client/icons/artwork.ts)
- 感谢 **dsh-cua** 的维护者和贡献者提供原生桌面操作 API、应用授权机制、MCP 接入和操作文档。本插件的权限面板对接 dsh-cua 的授权记录，中英文 Skill 参考了上游操作指南。 [dsh-cua](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.3.0-rc.4/packages/computer-use/cua) · [dsh-cua MCP](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.3.0-rc.4/packages/computer-use/cua-mcp)
- 感谢 **OpenCode** 团队和贡献者提供 Desktop、TUI 和 Skill 注册所用的插件接口。 [OpenCode 插件文档](https://opencode.ai/docs/build/plugins)

## 许可证

本项目按 MIT 许可证开源。 [LICENSE](LICENSE)
