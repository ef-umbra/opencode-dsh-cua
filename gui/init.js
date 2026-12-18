const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const managePermissions = require("./permissions")

const TITLE = "自动电脑操作"
const DIALOG_ID = "permissions"
const STATUS = {
  denied: "已拒绝",
  ask: "下次询问",
}
const MUTED = Object.freeze({ size: 13, color: "text-weak" })
const ROW = Object.freeze({ w: "full", align: "center", gap: 12, px: 12, py: 8, minH: 44 })

module.exports = plugin.defineWindow((ctx) => {
  const { App, Dialog, Process } = ctx.services
  const changed = ctx.CreateSignal()
  let rows = null
  let busy = false
  let error = ""

  async function update(action, row) {
    if (busy) return
    busy = true
    error = ""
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
        error => process.stdout.write(JSON.stringify({ error: error.message }))
      )`
      const result = await Process.RunAsync({
        program: ctx.options.nodePath || "node",
        args: ["--input-type=commonjs", "-"],
        stdin: script,
        timeout: 12,
      })
      if (!result.ok) {
        throw new Error(result.timedOut ? "读取权限超时，请重试。" : result.error || "权限程序运行失败。请检查 Node.js 是否可用。")
      }
      const response = JSON.parse(result.stdout)
      if (response.error) throw new Error(response.error)
      if (!Array.isArray(response.apps)) throw new Error("权限程序返回了无法识别的结果。")
      rows = response.apps
      if (action !== "list") App.Announce(`${row.name}的权限已更新`)
    } catch (cause) {
      error = cause.message || String(cause)
      App.Announce(`应用权限操作失败。${error}`)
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
        text: "再次询问",
        label: `下次访问${row.name}时再次询问`,
        variant: "ghost",
        size: "small",
        disabled,
        onPress: () => update("ask", row),
      }))
    }
    actions.push(ui.switch({
      checked,
      disabled,
      label: `${row.name}的操控权限`,
      help: checked ? "取消授权并阻止后续访问" : "始终允许 OpenCode 操控此应用",
      onChange: ({ checked: enabled }) => {
        if (typeof enabled === "boolean" && enabled !== checked) return update(enabled ? "allow" : "revoke", row)
      },
    }))
    const label = [ui.text(row.name, { size: 14, weight: "medium", truncate: true, help: row.name })]
    if (STATUS[row.state]) label.push(ui.text(STATUS[row.state], { size: 12, color: "text-weak" }))
    return ui.row(ROW, { key: row.id }, [ui.col({ gap: 3, grow: 1, minW: 0, shrink: true }, label), ...actions])
  }

  function renderSection(title, applications, empty) {
    const sectionRows = applications.length ? applications.map(renderRow) : [ui.text(empty, MUTED, { px: 12, py: 10 })]
    return ui.col({ key: title, w: "full", gap: 6 }, [
      ui.text(title, { role: "heading", size: 13, weight: "semibold" }),
      ui.col({ w: "full", fill: "surface-1", border: "border-weak", radius: 8, clip: true }, sectionRows),
    ])
  }

  ctx.AddCommand({ id: "open", title: "自动电脑操作 · 应用权限", run: open })
  ctx.AddSlot({
    id: "sidebar",
    at: "sidebar.footer",
    render: (view) => view.Memo("entry", 0, () => ui.row({
      role: "button",
      label: TITLE,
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
      ui.text(TITLE, { size: 13, color: "text-faint", hoverGroupColor: "text-chrome", truncate: true, shrink: true }),
    ])),
  })
  ctx.AddDialog({
    id: DIALOG_ID,
    title: "自动电脑操作 · 应用权限",
    size: "tall",
    render: (view) => view.Memo("permissions", changed.Version(), () => {
      const content = [ui.row({ w: "full", align: "center", gap: 16, justify: "between" }, [
        ui.text("管理 OpenCode 通过 dsh-cua 操控应用的权限。", MUTED, { grow: 1, shrink: true, wrap: true, lineHeight: 20 }),
        ui.button({ text: "刷新", size: "small", variant: "ghost", disabled: busy, onPress: () => update("list") }),
      ])]
      if (error) {
        content.push(ui.text(error, { color: "status-danger", wrap: true }))
      } else if (busy && !rows) {
        content.push(ui.text("正在读取应用权限…", MUTED))
      }
      if (rows) {
        const sections = [
          renderSection("会话允许", rows.filter((row) => row.state === "session"), "暂无会话授权"),
          renderSection("始终允许", rows.filter((row) => row.state === "allowed"), "暂无长期授权"),
        ]
        const other = rows.filter((row) => row.state === "denied" || row.state === "ask")
        if (other.length) sections.push(renderSection("其他授权状态", other))
        content.push(ui.col({ w: "full", maxH: 392, minH: 0, shrink: true, scrollY: true, gap: 14 }, sections))
      }
      return ui.col({ w: "full", gap: 18, pad: 20 }, content)
    }),
  })
  ctx.FocusChanged.Connect((focused) => {
    if (focused && Dialog.IsOpen(DIALOG_ID)) return update("list")
  })
})
