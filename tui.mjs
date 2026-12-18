import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { Plugin } from "@opencode/plugin/tui"

const TITLE = "自动电脑操作 · 应用权限"
const GROUPS = {
  session: "会话允许",
  allowed: "始终允许",
  denied: "其他授权状态",
  ask: "其他授权状态",
}
const STATUS = { session: "会话允许", allowed: "始终允许", denied: "已拒绝", ask: "下次询问" }
const ORDER = { session: 0, allowed: 1, denied: 2, ask: 2 }
const REFRESH = "refresh"
const runFile = promisify(execFile)
const permissionsPath = fileURLToPath(new URL("./gui/permissions.js", import.meta.url))
const script = `
  require(process.argv[1])(JSON.parse(process.argv[2])).then(
    apps => process.stdout.write(JSON.stringify({ apps })),
    error => process.stdout.write(JSON.stringify({ error: error.message }))
  )
`

export default Plugin.define({
  id: "opencode-dsh-cua",
  setup(context) {
    if (process.platform !== "win32") return

    const { dialog, toast } = context.ui
    let busy = false
    let disposed = false

    async function readPermissions(action, row) {
      const options = {
        action,
        id: row?.id,
        version: row?.version,
        dshHome: context.options.dshHome,
        dshPackageDir: context.options.dshPackageDir,
      }
      const { stdout } = await runFile(context.options.nodePath || "node", [
        "--input-type=commonjs", "-e", script, permissionsPath, JSON.stringify(options),
      ], { encoding: "utf8", timeout: 12_000, windowsHide: true })
      const result = JSON.parse(stdout)
      if (result.error) throw new Error(result.error)
      if (!Array.isArray(result.apps)) throw new Error("权限程序返回了无法识别的结果。")
      return result.apps
    }

    async function open() {
      if (busy) return
      busy = true
      try {
        let apps = await readPermissions("list")
        let current
        while (!disposed) {
          const rows = [...apps].sort((left, right) => ORDER[left.state] - ORDER[right.state])
          const selected = await dialog.select({
            title: TITLE,
            current,
            options: [
              ...rows.map((row) => ({
                title: row.name,
                value: row.id,
                category: GROUPS[row.state],
                description: STATUS[row.state],
              })),
              { title: "刷新", value: REFRESH, category: "操作", description: rows.length ? undefined : "暂无应用授权记录" },
            ],
          })
          if (disposed || selected === undefined) return
          if (selected === REFRESH) {
            apps = await readPermissions("list")
            continue
          }

          const row = apps.find((app) => app.id === selected)
          if (!row) continue
          current = row.id
          const allowed = row.state === "allowed" || row.state === "session"
          const actions = allowed ? [{ title: "取消授权", value: "revoke", description: "撤销长期和会话授权，并阻止后续访问" }]
            : [{ title: "始终允许", value: "allow", description: "允许此应用供后续 MCP 会话使用" }]
          if (row.state === "denied") {
            actions.unshift({ title: "再次询问", value: "ask", description: "下次访问时由你审批" })
          }
          const action = await dialog.select({ title: `${row.name} · ${STATUS[row.state]}`, options: actions })
          if (disposed) return
          if (action === undefined) continue
          if (action !== "ask") {
            const confirmed = await dialog.confirm({
              title: action === "allow" ? "始终允许" : "取消授权",
              message: action === "allow" ? `允许 OpenCode 通过 dsh-cua 操控 ${row.name}？`
                : `撤销 ${row.name} 的长期和会话授权，并阻止后续访问？`,
              label: { confirm: action === "allow" ? "允许" : "撤销", cancel: "返回" },
            })
            if (disposed) return
            if (!confirmed) continue
          }
          try {
            apps = await readPermissions(action, row)
            if (!disposed) toast.show({ message: `${row.name}的权限已更新`, variant: "success" })
          } catch (error) {
            if (disposed) return
            await dialog.alert({ title: TITLE, message: error.message })
            if (!disposed) apps = await readPermissions("list")
          }
        }
      } catch (error) {
        if (!disposed) await dialog.alert({ title: TITLE, message: error.message })
      } finally {
        busy = false
      }
    }

    context.keymap.layer(() => ({
      mode: "global",
      commands: [{
        id: "opencode-dsh-cua.open",
        title: TITLE,
        group: "dsh-cua",
        palette: true,
        slash: { name: "dsh-cua" },
        run: open,
      }],
    }))

    return () => { disposed = true }
  },
})
