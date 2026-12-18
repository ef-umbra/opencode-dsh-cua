# opencode-dsh-cua

[简体中文](README.md) · [Changelog (Chinese)](CHANGELOG.md) · [MIT License](LICENSE)

View, revoke, or restore dsh-cua application access from OpenCode Desktop and TUI. The plugin also registers the `dsh-cua` skill so agents can inspect and operate desktop applications through the configured MCP server.

## Installation

The permission panels support Windows, OpenCode V2, and the default JSON permission stores in dsh-cua. The current plugin version, v0.1.3, is compatible with OpenCode v2.6.4 (verified in Desktop and TUI) and supports dsh-cua `0.3.0-rc.3` and `0.3.0-rc.4`. Desktop requires GUI plugin contract 1.21 or a later 1.x version. The default setup uses Node.js on PATH and an npm installation of `@deepseek-ai/dsh`.

### Install the OpenCode plugin

The plugin source is distributed through GitHub. Run the following command to install it.

```sh
opencode plugin add github:ef-umbra/opencode-dsh-cua
```

The command installs the plugin and adds it to your global OpenCode configuration. You can also add `"github:ef-umbra/opencode-dsh-cua"` to the existing `plugins` array in `~/.config/opencode/opencode.jsonc`. To pin a version, append `#` followed by an existing Git tag or full commit hash. [OpenCode plugin installation documentation](https://opencode.ai/docs/plugins#manage)

If you cloned the repository or extracted its source from GitHub, use the absolute path to the source root as the `plugins` entry, such as `"C:/path/to/opencode-dsh-cua"`. Use the directory that contains `package.json`. The global entry loads Desktop, TUI, and the skill across local workspaces.

### Connect dsh-cua MCP

Connect `dsh --profile cua-mcp` in your global OpenCode configuration. Merge the `mcp.servers.dsh-cua` entry below into the existing configuration. `DSH_CUA_CONSENT=elicit` prompts the user when a new request needs approval. [DSH CUA MCP documentation](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/computer-use/cua-mcp/README.md)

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

Run `opencode plugin list` to confirm the `opencode-dsh-cua` plugin ID, then use `opencode mcp list` to check that `dsh-cua` is connected. On first load in Desktop, enable the plugin and approve its `process` capability when prompted.

### Plugin options

To customize the plugin, use an object for its existing `plugins` entry. For example, `{ "package": "github:ef-umbra/opencode-dsh-cua", "options": { "skillLanguage": "en" } }` registers the English skill. For a local installation, set `package` to the source directory.

| Option | Purpose |
| --- | --- |
| `dshHome` | Match the `DSH_HOME` used by your dsh-cua MCP process. Defaults to the `DSH_HOME` environment variable or `~/.dsh` when unset. |
| `dshPackageDir` | Directory containing the installed `@deepseek-ai/dsh` package. Defaults to the Windows global npm installation location. |
| `nodePath` | Absolute path to `node.exe`. Defaults to `node` on PATH. |
| `skillLanguage` | Set `zh-CN` for Simplified Chinese or `en` for English. The default, `auto`, uses Simplified Chinese for Chinese system locales on the OpenCode server and English for all other locales. Set it explicitly if you use a remote server. |

## Usage

The plugin UI supports Simplified Chinese and English. Desktop follows the OpenCode interface language, which can follow the system setting. At startup, TUI checks `LC_ALL`, `LC_MESSAGES`, then `LANG`, and uses the Windows display language when none is set. Chinese locales use Simplified Chinese and all other locales use English. `skillLanguage` controls the skill language used by the agent.

- **Desktop** — Click the cursor icon labeled **Computer Use** at the bottom of the left sidebar, or search for **Computer Use · App Permissions** in the command palette.
- **TUI** — Enter `/dsh-cua`, or search for **Computer Use · App Permissions** in the command palette. Use the arrow keys to select an app, Enter to see its actions, and Esc to go back. Choose **Refresh** to reload the permission list.
- **Agent** — Include `@dsh-cua` in a prompt to load the selected operating skill ([English](skills/dsh-cua/SKILL.en.md) / [简体中文](skills/dsh-cua/SKILL.md)). Agents can also load it when handling desktop tasks. The connected dsh-cua MCP server performs the desktop operations.

Desktop and TUI share the local `cua-mcp` permission store. The panel shows session grants (**会话允许**) and persistent grants (**始终允许**) separately, with denied or pending decisions below them. Session grant records can include MCP connections that have already ended.

| Action | Effect |
| --- | --- |
| Always allow (**始终允许**) | Save an application grant for future MCP connections that use the same profile. |
| Revoke access (**取消授权**) | Remove persistent and session grants and save a denial. Native operations already in progress can finish, after which existing handles become invalid. |
| Ask again (**再次询问**) | Clear the denial. With `elicit` enabled, the next access request prompts the user. An application with only a denial temporarily disappears from the list after it is cleared. |

## Screenshots

### Desktop

On the new session screen, click **自动电脑操作** at the bottom of the left sidebar. The red outline and arrow mark the entry.

![OpenCode Desktop in dark mode with a red outline and arrow marking the computer-use entry](docs/images/desktop-entry.png)

The permissions panel groups apps by access status. Use the switches to grant persistent access or revoke access, and choose **刷新** to reload the permission store. The screenshot uses sample app names.

![Desktop permissions panel showing session grants, persistent grants, and other permission states](docs/images/desktop-permissions.png)

### TUI

Enter `/dsh-cua` to open the permission list. Search for an app and press Enter to see the available actions. The screenshot uses sample app names.

![TUI permission list showing the search field, sample apps, and permission states](docs/images/tui-permissions.png)

## Development and verification

Run `npm test`. The tests use a temporary permission store and cover application aliases, permission changes, asking again, concurrent writes, and unsupported store versions. Point `DSH_TEST_PACKAGE_DIR` to the installed DSH package if it is in a custom location. See the [development conventions](AGENTS.md) before contributing.

## Acknowledgments

- Thanks to the **DeepSeek Harness (DSH)** team and contributors for the harness and its `cua-mcp` profile, which let OpenCode connect to desktop automation through MCP. The sidebar cursor is adapted from DSH's `cursor-outline` icon. This project retains the upstream copyright and MIT license notice. [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [Icon source](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/packages/client/ui-primitives/src/client/icons/artwork.ts)
- Thanks to the **dsh-cua** maintainers and contributors for the native desktop automation API, application authorization, MCP integration, and documentation. This plugin's permission panels use dsh-cua's authorization records, and the Chinese and English skills draw on the upstream operating guide. [dsh-cua](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.3.0-rc.4/packages/computer-use/cua) · [dsh-cua MCP](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.3.0-rc.4/packages/computer-use/cua-mcp)
- Thanks to the **OpenCode** team and contributors for the plugin APIs used by the Desktop and TUI panels and for skill registration. [OpenCode plugin documentation](https://opencode.ai/docs/build/plugins)

## License

This project is open source under the MIT License. [LICENSE](LICENSE)
