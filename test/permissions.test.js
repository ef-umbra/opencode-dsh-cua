const assert = require("node:assert/strict")
const { execFileSync, spawnSync } = require("node:child_process")
const { createHash } = require("node:crypto")
const { mkdtemp, mkdir, readFile, realpath, rm, writeFile } = require("node:fs/promises")
const { tmpdir } = require("node:os")
const { join } = require("node:path")
const { test } = require("node:test")
const managePermissions = require("../gui/permissions")
const english = require("../gui/locales/en.json")
const chinese = require("../gui/locales/zh.json")
const traditionalLocale = require("../gui/locales/zht.json")

const appId = (digit) => digit.repeat(64)
const grant = (digit, name) => ({ id: appId(digit), name })
const app = (fields) => ({ revoked: 0, sessions: {}, ...fields })
const session = (digit, name, decision) => ({ identity: grant(digit, name), decision, revision: 1 })

async function fixture(t, applications) {
  const home = await mkdtemp(join(tmpdir(), "opencode-cua-permissions-"))
  t.after(() => rm(home, { recursive: true, force: true }))
  const profile = join(home, "profiles", "cua-mcp")
  const desktop = join(home, "profiles", "desktop")
  const storage = join(home, "storages")
  await Promise.all([mkdir(profile, { recursive: true }), mkdir(desktop, { recursive: true }), mkdir(storage)])

  async function store(directory) {
    const hash = createHash("sha256").update(await realpath(directory)).digest("hex")
    const name = `cua_permissions_${hash}`
    return { file: join(storage, `${name}.json`), unit: { name, version: 1 } }
  }

  const { file, unit } = await store(profile)
  const desktopStore = await store(desktop)
  await writeFile(desktopStore.file, JSON.stringify({ unit: desktopStore.unit, global: { migrated: true,
    applications: { [appId("e")]: app({ always: grant("e", "Only in DeepSeek Desktop") }) } }, tables: {} }))
  const snapshot = { unit, global: { migrated: true, firstUseDismissed: true, applications }, tables: {} }
  await writeFile(file, JSON.stringify(snapshot))

  const options = { dshHome: home, dshPackageDir: process.env.DSH_TEST_PACKAGE_DIR }
  const run = (action, row = {}) => managePermissions({ ...options, action, id: row.id, version: row.version })
  const read = async () => JSON.parse(await readFile(file, "utf8"))
  return { run, read, file, snapshot, options }
}

test("projects actual MCP grants and joins transitive provider identities", async (t) => {
  const { run, options } = await fixture(t, {
    [appId("a")]: app({ always: grant("a", "Editor"), attributes: { "windows.path": ["editor"] } }),
    [appId("b")]: app({ attributes: { "windows.path": ["editor"], "windows.id": ["editor-app"] } }),
    [appId("c")]: app({ sessions: { active: session("c", "Editor alias", "allow") }, attributes: { "windows.id": ["editor-app"] } }),
    [appId("d")]: app({ sessions: { active: session("d", "Notes", "allow") } }),
  })
  const rows = await run("list")
  assert.deepEqual(rows.map(({ name, state }) => [name, state]), [["Editor", "allowed"], ["Notes", "session"]])
  for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ["id", "name", "state", "version"])

  const input = `(${managePermissions.toString()})(${JSON.stringify({ ...options, action: "list" })})` +
    ".then(apps => process.stdout.write(JSON.stringify({ apps })))"
  const result = execFileSync(process.execPath, ["--input-type=commonjs", "-"], { input, encoding: "utf8" })
  assert.deepEqual(JSON.parse(result).apps, rows)
})

test("revokes every matched handle, persists the denial, and asks again on explicit request", async (t) => {
  const { run, read } = await fixture(t, {
    [appId("a")]: app({ always: grant("a", "Editor"), sessions: { active: session("a", "Editor", "allow") } }),
    [appId("b")]: app({ attributes: { "cua.id": [appId("a")] }, sessions: { old: session("b", "Editor alias", "allow") } }),
    [appId("c")]: app({ always: grant("c", "Unrelated") }),
  })
  const findEditor = (rows) => rows.find((row) => row.id === appId("a"))
  const original = findEditor(await run("list"))
  const revoked = findEditor(await run("revoke", original))
  assert.equal(revoked.state, "denied")
  const { global: { applications } } = await read()
  assert.deepEqual(applications[appId("a")], { revoked: 1,
    sessions: { active: { ...session("a", "Editor", "ask"), revision: 2 } }, alwaysDeny: grant("a", "Editor") })
  assert.equal(applications[appId("b")].revoked, 1)
  assert.equal(applications[appId("b")].sessions.old.decision, "ask")
  assert.deepEqual(applications[appId("c")], app({ always: grant("c", "Unrelated") }))
  await assert.rejects(run("allow", original), { code: "STALE_PERMISSION" })
  const asking = findEditor(await run("ask", revoked))
  assert.equal(asking.state, "ask")
  assert.equal(findEditor(await run("allow", asking)).state, "allowed")
  assert.equal((await read()).global.applications[appId("a")].sessions.active.decision, "ask")
})

test("handles a denial with no session and preserves the latest external edits", async (t) => {
  const { run, read, file, snapshot } = await fixture(t, {
    [appId("a")]: app({ alwaysDeny: grant("a", "Editor") }),
  })
  const [denied] = await run("list")
  snapshot.global.applications[appId("b")] = app({ always: grant("b", "Notes") })
  await writeFile(file, JSON.stringify(snapshot))
  const rows = await run("ask", denied)
  assert.deepEqual(rows.map((row) => row.name), ["Notes"])
  assert.equal((await read()).global.applications[appId("a")].alwaysDeny, undefined)
  assert.equal((await read()).global.firstUseDismissed, true)
})

test("rejects unsupported storage versions and simultaneous stale permission writes", async (t) => {
  const { run, file, snapshot, options } = await fixture(t, {
    [appId("a")]: app({ always: grant("a", "Editor") }),
  })
  const [row] = await run("list")
  const results = await Promise.allSettled([run("revoke", row), run("revoke", row)])
  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1)
  assert.equal(results.find(({ status }) => status === "rejected").reason.code, "STALE_PERMISSION")

  snapshot.unit.version = 2
  await writeFile(file, JSON.stringify(snapshot))
  await assert.rejects(run("revoke", row), { code: "INVALID_STORE" })
  const node = spawnSync(process.execPath, ["--input-type=commonjs", "-"], { encoding: "utf8",
    input: `(${managePermissions.toString()})(${JSON.stringify({ ...options, action: "list" })})` +
      ".catch(error => process.stdout.write(JSON.stringify({ code: error.code, args: error.args })))" })
  const error = JSON.parse(node.stdout)
  assert.equal(error.code, "INVALID_STORE")
  assert.match(chinese[error.code], /格式不兼容/)
  assert.match(english[error.code], /format is not supported/)
  assert.deepEqual(Object.keys(chinese).sort(), Object.keys(english).sort())
  assert.deepEqual(traditionalLocale, chinese)
})

test("rejects unsupported or mismatched DSH package versions", async (t) => {
  const { options } = await fixture(t, {})
  const packages = async (cuaVersion, atomicVersion) => {
    const root = await mkdtemp(join(tmpdir(), "opencode-cua-dsh-"))
    t.after(() => rm(root, { recursive: true, force: true }))
    for (const [name, version] of [["dsh-cua", cuaVersion], ["dsh-atomic-write", atomicVersion]]) {
      const directory = join(root, "node_modules", "@deepseek-ai", name)
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, "package.json"), JSON.stringify({ name: `@deepseek-ai/${name}`, version }))
    }
    return root
  }
  for (const [cua, atomic] of [["0.3.0-rc.2", "0.3.0-rc.2"], ["0.3.0-rc.5", "0.3.0-rc.5"], ["0.3.0-rc.3", "0.3.0-rc.4"]]) {
    const dshPackageDir = await packages(cua, atomic)
    await assert.rejects(managePermissions({ ...options, dshPackageDir, action: "list" }), (error) => {
      assert.equal(error.code, "UNSUPPORTED_VERSION")
      assert.deepEqual(error.args, { supported: "0.3.0-rc.3 / 0.3.0-rc.4", cua, atomic })
      return true
    })
  }
})
