import { execFile } from "node:child_process"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { Plugin } from "@opencode/plugin/tui"

const ORDER = { session: 0, allowed: 1, denied: 2, ask: 2 }
const REFRESH = "refresh"
const runFile = promisify(execFile)
const permissionsPath = fileURLToPath(new URL("./gui/permissions.js", import.meta.url))
const script = `
  require(process.argv[1])(JSON.parse(process.argv[2])).then(
    apps => process.stdout.write(JSON.stringify({ apps })),
    error => process.stdout.write(JSON.stringify({ error: { code: error.code, args: error.args } }))
  )
`

async function terminalLocale() {
  const locale = [process.env.LC_ALL, process.env.LC_MESSAGES, process.env.LANG].find((value) => value?.trim())
  if (locale) return locale
  try {
    const { stdout } = await runFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "(Get-UICulture).Name"],
      { encoding: "utf8", timeout: 3_000, windowsHide: true })
    return stdout.trim()
  } catch {
    return "en"
  }
}

export default Plugin.define({
  id: "opencode-dsh-cua",
  async setup(context) {
    if (process.platform !== "win32") return

    const locale = await terminalLocale()
    const language = /^zh(?:[-_.@]|$)|^zht$/i.test(locale.trim()) ? "zh" : "en"
    const catalog = JSON.parse(await readFile(new URL(`./gui/locales/${language}.json`, import.meta.url), "utf8"))
    const t = (key, args = {}) => (Object.hasOwn(catalog, key) ? catalog[key] : catalog.STORE_ERROR)
      .replace(/\{\{(\w+)\}\}/g, (_, name) => args[name] ?? "")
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
      let stdout
      try {
        const result = await runFile(context.options.nodePath || "node", [
          "--input-type=commonjs", "-e", script, permissionsPath, JSON.stringify(options),
        ], { encoding: "utf8", timeout: 12_000, windowsHide: true })
        stdout = result.stdout
      } catch (error) {
        throw { code: error.killed ? "PERMISSIONS_TIMEOUT" : "PROCESS_FAILED" }
      }
      let result
      try {
        result = JSON.parse(stdout)
      } catch {
        throw { code: "INVALID_RESPONSE" }
      }
      if (result?.error) throw result.error
      if (!Array.isArray(result?.apps)) throw { code: "INVALID_RESPONSE" }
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
            title: t("title"),
            placeholder: t("search"),
            current,
            options: [
              ...rows.map((row) => ({
                title: row.name,
                value: row.id,
                category: t(ORDER[row.state] === 2 ? "other" : row.state),
                description: t(row.state),
              })),
              { title: t("refresh"), value: REFRESH, category: t("actions"), description: rows.length ? undefined : t("noRecords") },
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
          const actions = allowed ? [{ title: t("revoke"), value: "revoke", description: t("revokeHelp") }]
            : [{ title: t("allowed"), value: "allow", description: t("allowHelp") }]
          if (row.state === "denied") {
            actions.unshift({ title: t("askAgain"), value: "ask", description: t("askAgainHelp") })
          }
          const action = await dialog.select({ title: t("appActions", { name: row.name, status: t(row.state) }), placeholder: t("search"), options: actions })
          if (disposed) return
          if (action === undefined) continue
          if (action !== "ask") {
            const confirmed = await dialog.confirm({
              title: t(action === "allow" ? "allowed" : "revoke"),
              message: t(action === "allow" ? "allowPrompt" : "revokePrompt", row),
              label: { confirm: t(action === "allow" ? "confirmAllow" : "confirmRevoke"), cancel: t("back") },
            })
            if (disposed) return
            if (!confirmed) continue
          }
          try {
            apps = await readPermissions(action, row)
            if (!disposed) toast.show({ message: t("updated", row), variant: "success" })
          } catch (error) {
            if (disposed) return
            await dialog.alert({ title: t("title"), message: t(error?.code, error?.args) })
            if (!disposed) apps = await readPermissions("list")
          }
        }
      } catch (error) {
        if (!disposed) await dialog.alert({ title: t("title"), message: t(error?.code, error?.args) })
      } finally {
        busy = false
      }
    }

    context.keymap.layer(() => ({
      mode: "global",
      commands: [{
        id: "opencode-dsh-cua.open",
        title: t("title"),
        group: "dsh-cua",
        palette: true,
        slash: { name: "dsh-cua" },
        run: open,
      }],
    }))

    return () => { disposed = true }
  },
})
