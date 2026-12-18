const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const managePermissions = require("./permissions")

const DIALOG_ID = "permissions"
const MUTED = Object.freeze({ size: 13, color: "text-weak" })
const ROW = Object.freeze({ w: "full", align: "center", gap: 12, px: 12, py: 8, minH: 44 })

module.exports = plugin.defineWindow((ctx) => {
  const { App, Dialog, I18n, Process } = ctx.services
  const changed = ctx.CreateSignal()
  const t = (key, args) => I18n.T(key, args)
  const errorText = ({ code, args }) => t(typeof code === "string" && I18n.Has(code) ? code : "STORE_ERROR", args)
  let rows = null
  let busy = false
  let error = null

  async function update(action, row) {
    if (busy) return
    busy = true
    error = null
    changed.Fire()
    try {
      const options = {
        action,
        id: row?.id,
        version: row?.version,
        dshHome: ctx.options.dshHome,
        dshPackageDir: ctx.options.dshPackageDir,
      }
      const script = `(${managePermissions.toString()})(${JSON.stringify(options)}).then(
        apps => process.stdout.write(JSON.stringify({ apps })),
        error => process.stdout.write(JSON.stringify({ error: { code: error.code, args: error.args } }))
      )`
      const result = await Process.RunAsync({
        program: ctx.options.nodePath || "node",
        args: ["--input-type=commonjs", "-"],
        stdin: script,
        timeout: 12,
      }).catch(() => ({ ok: false }))
      if (!result.ok) {
        throw { code: result.timedOut ? "PERMISSIONS_TIMEOUT" : "PROCESS_FAILED" }
      }
      let response
      try {
        response = JSON.parse(result.stdout)
      } catch {
        throw { code: "INVALID_RESPONSE" }
      }
      if (response?.error) throw response.error
      if (!Array.isArray(response?.apps)) throw { code: "INVALID_RESPONSE" }
      rows = response.apps
      if (action !== "list") App.Announce(t("updated", row))
    } catch (cause) {
      error = cause ?? { code: "STORE_ERROR" }
      App.Announce(t("failed", { detail: errorText(error) }))
    } finally {
      busy = false
      changed.Fire()
    }
  }

  function open() {
    Dialog.Open(DIALOG_ID)
    return update("list")
  }

  function renderRow(row) {
    const checked = row.state === "allowed" || row.state === "session"
    const disabled = busy || Boolean(error)
    const actions = []
    if (row.state === "denied") {
      actions.push(ui.button({
        text: t("askAgain"),
        label: t("askAgainLabel", row),
        variant: "ghost",
        size: "small",
        disabled,
        onPress: () => update("ask", row),
      }))
    }
    actions.push(ui.switch({
      checked,
      disabled,
      label: t("permissionLabel", row),
      help: t(checked ? "revokeHelp" : "allowHelp"),
      onChange: ({ checked: enabled }) => {
        if (typeof enabled === "boolean" && enabled !== checked) return update(enabled ? "allow" : "revoke", row)
      },
    }))
    const label = [ui.text(row.name, { size: 14, weight: "medium", truncate: true, help: row.name })]
    if (!checked) label.push(ui.text(t(row.state), { size: 12, color: "text-weak" }))
    return ui.row(ROW, { key: row.id }, [ui.col({ gap: 3, grow: 1, minW: 0, shrink: true }, label), ...actions])
  }

  function renderSection(title, applications, empty) {
    const sectionRows = applications.length ? applications.map(renderRow) : [ui.text(empty, MUTED, { px: 12, py: 10 })]
    return ui.col({ key: title, w: "full", gap: 6 }, [
      ui.text(title, { role: "heading", size: 13, weight: "semibold" }),
      ui.col({ w: "full", fill: "surface-1", border: "border-weak", radius: 8, clip: true }, sectionRows),
    ])
  }

  ctx.AddSlot({
    id: "sidebar",
    at: "sidebar.footer",
    render: (view) => view.Memo("entry", t("sidebar"), () => ui.row({
      role: "button",
      label: t("sidebar"),
      focusable: true,
      w: "full",
      h: 28,
      px: 8,
      gap: 8,
      align: "center",
      radius: 6,
      hover: "surface-hover",
      press: "surface-press",
      hoverTransition: "instant",
      hoverGroup: true,
      onPress: open,
    }, [
      ui.icon("cursor", { size: 16, color: "text-faint", hoverGroupColor: "text-chrome" }),
      ui.text(t("sidebar"), { size: 13, color: "text-faint", hoverGroupColor: "text-chrome", truncate: true, shrink: true }),
    ])),
  })
  const registerCommand = () => ctx.AddCommand({ id: "open", title: t("title"), run: open })
  const registerDialog = () => ctx.AddDialog({
    id: DIALOG_ID,
    title: t("title"),
    size: "tall",
    render: (view) => view.Memo("permissions", changed.Version(), () => {
      const content = [ui.row({ w: "full", align: "center", gap: 16, justify: "between" }, [
        ui.text(t("intro"), MUTED, { grow: 1, shrink: true, wrap: true, lineHeight: 20 }),
        ui.button({ text: t("refresh"), size: "small", variant: "ghost", disabled: busy, onPress: () => update("list") }),
      ])]
      if (error) {
        content.push(ui.text(errorText(error), { color: "status-danger", wrap: true }))
      } else if (busy && !rows) {
        content.push(ui.text(t("loading"), MUTED))
      }
      if (rows) {
        const sections = [
          renderSection(t("session"), rows.filter((row) => row.state === "session"), t("noSessions")),
          renderSection(t("allowed"), rows.filter((row) => row.state === "allowed"), t("noGrants")),
        ]
        const other = rows.filter((row) => row.state === "denied" || row.state === "ask")
        if (other.length) sections.push(renderSection(t("other"), other))
        content.push(ui.col({ w: "full", maxH: 392, minH: 0, shrink: true, scrollY: true, gap: 14 }, sections))
      }
      return ui.col({ w: "full", gap: 18, pad: 20 }, content)
    }),
  })
  let command = registerCommand()
  let dialog = registerDialog()
  let title = t("title")
  App.LocaleChanged.Connect(() => {
    const nextTitle = t("title")
    if (nextTitle === title) return
    title = nextTitle
    const wasOpen = Dialog.IsOpen(DIALOG_ID)
    if (wasOpen) Dialog.Close()
    command.Withdraw()
    dialog.Withdraw()
    command = registerCommand()
    dialog = registerDialog()
    changed.Fire()
    if (wasOpen) Dialog.Open(DIALOG_ID)
  })
  ctx.FocusChanged.Connect((focused) => {
    if (focused && Dialog.IsOpen(DIALOG_ID)) return update("list")
  })
})
