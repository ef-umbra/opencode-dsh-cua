// Executed by Node from stdin. This function has no dependencies on the GUI VM.
module.exports = async function managePermissions(options) {
  const { createHash } = require("node:crypto")
  const { readFile, realpath } = require("node:fs/promises")
  const { homedir } = require("node:os")
  const { createRequire } = require("node:module")
  const { isAbsolute, join, resolve } = require("node:path")

  const hash = (value) => createHash("sha256").update(value).digest("hex")
  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
  const isId = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value)
  const isRevision = (value) => Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
  const isIdentity = (identity, id) => isObject(identity) && identity.id === id && typeof identity.name === "string"
  const isApplication = (app, id) => isId(id) && isObject(app) && isRevision(app.revoked) && isObject(app.sessions)
    && (app.always === undefined || isIdentity(app.always, id))
    && (app.alwaysDeny === undefined || isIdentity(app.alwaysDeny, id))
    && !(app.always && app.alwaysDeny)
    && (app.attributes === undefined || (isObject(app.attributes) && Object.entries(app.attributes).every(([key, values]) =>
      key && Array.isArray(values) && values.every((value) => typeof value === "string" && value.length > 0))))
    && Object.values(app.sessions).every((session) => isObject(session) && isIdentity(session.identity, id)
      && isRevision(session.revision) && ["allow", "deny", "ask"].includes(session.decision))

  const dshHome = options.dshHome || process.env.DSH_HOME?.trim() || join(homedir(), ".dsh")
  if (!isAbsolute(dshHome)) throw failure("INVALID_HOME")
  const profilePath = join(dshHome, "profiles", "cua-mcp")
  let profileDirectory
  try {
    profileDirectory = await realpath(profilePath)
  } catch (error) {
    if (error.code !== "ENOENT") throw error
    throw failure("PROFILE_MISSING")
  }

  const packageDir = options.dshPackageDir || defaultPackageDirectory()
  if (!isAbsolute(packageDir)) throw failure("INVALID_PACKAGE_DIR")
  const requireDsh = createRequire(join(packageDir, "package.json"))
  const supportedVersions = ["0.3.0-rc.3", "0.3.0-rc.4"]
  let cuaVersion, atomicVersion
  try {
    cuaVersion = requireDsh("@deepseek-ai/dsh-cua/package.json").version
    atomicVersion = requireDsh("@deepseek-ai/dsh-atomic-write/package.json").version
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error
    throw failure("PACKAGE_MISSING")
  }
  if (cuaVersion !== atomicVersion || !supportedVersions.includes(cuaVersion)) {
    throw failure("UNSUPPORTED_VERSION", { supported: supportedVersions.join(" / "), cua: cuaVersion, atomic: atomicVersion })
  }
  const { withFileLock, writeFileAtomic } = requireDsh("@deepseek-ai/dsh-atomic-write")
  const unit = `cua_permissions_${hash(profileDirectory)}`
  const filename = join(dshHome, "storages", `${unit}.json`)
  const deadline = AbortSignal.timeout(8_000)
  const withProfileLock = (run) => withFileLock(join(profileDirectory, "cua-permissions"), run, { signal: deadline })

  if (options.action === "list") {
    return withProfileLock(async () => project(groups(await readStore())))
  }
  if (!["allow", "revoke", "ask"].includes(options.action) || !isId(options.id) || !isId(options.version)) {
    throw failure("INVALID_ACTION")
  }

  const members = await withProfileLock(async () => selectedGroup(await readStore()).map(([id]) => id).sort())
  // DSH takes the application lease before the profile lock for native dispatch.
  // Taking the same leases lets an in-flight native action finish before revocation.
  return withApplicationLocks(0, () => withProfileLock(async () => {
    const document = await readStore()
    const group = selectedGroup(document)
    if (group.length !== members.length || group.some(([id]) => !members.includes(id))) throw stale()
    const row = describe(group)
    if (options.action === "ask" && row.state !== "denied") throw stale()
    for (const [id, app] of group) {
      delete app.alwaysDeny
      if (options.action === "revoke") {
        delete app.always
        app.revoked += 1
      }
      for (const session of Object.values(app.sessions)) {
        const reset = options.action === "revoke" ? session.decision !== "ask" : session.decision === "deny"
        if (reset) {
          session.decision = "ask"
          session.revision += 1
        }
      }
      if (id === row.id) {
        if (options.action === "allow") app.always = row.identity
        if (options.action === "revoke") app.alwaysDeny = row.identity
      }
    }
    const apps = project(groups(document))
    await writeFileAtomic(filename, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
    return apps
  }))

  function withApplicationLocks(index, run) {
    if (index === members.length) return run()
    return withFileLock(join(profileDirectory, `cua-application-${members[index]}`),
      () => withApplicationLocks(index + 1, run), { signal: deadline })
  }

  function defaultPackageDirectory() {
    const appData = process.env.APPDATA || join(homedir(), "AppData", "Roaming")
    return resolve(process.env.npm_config_prefix || join(appData, "npm"), "node_modules", "@deepseek-ai", "dsh")
  }

  async function readStore() {
    let text
    try {
      text = await readFile(filename, "utf8")
    } catch (error) {
      if (error.code === "ENOENT") return null
      throw error
    }
    let document
    try {
      document = JSON.parse(text)
    } catch {
      throw failure("INVALID_STORE")
    }
    if (document?.unit?.name !== unit || document.unit.version !== 1 || !isObject(document.tables)
      || document.global?.migrated !== true || !isObject(document.global.applications)
      || !Object.entries(document.global.applications).every(([id, app]) => isApplication(app, id))) {
      throw failure("INVALID_STORE")
    }
    return document
  }

  function groups(document) {
    const entries = Object.entries(document?.global.applications ?? {})
    const groups = []
    const seen = new Set()
    const byAttribute = new Map()
    const attributed = entries.map(([id, app]) => {
      const attributes = { ...app.attributes, "cua.id": [id, ...(app.attributes?.["cua.id"] ?? [])] }
      return Object.entries(attributes).flatMap(([name, values]) => values.map((value) => JSON.stringify([name, value])))
    })
    for (const [index, attributes] of attributed.entries()) {
      for (const attribute of attributes) {
        if (!byAttribute.has(attribute)) byAttribute.set(attribute, [])
        byAttribute.get(attribute).push(index)
      }
    }
    for (const [index] of entries.entries()) {
      if (seen.has(index)) continue
      const group = [index]
      seen.add(index)
      for (const member of group) {
        for (const attribute of attributed[member]) {
          for (const match of byAttribute.get(attribute) ?? []) {
            if (seen.has(match)) continue
            seen.add(match)
            group.push(match)
          }
          byAttribute.delete(attribute)
        }
      }
      groups.push(group.sort((a, b) => a - b).map((member) => entries[member]))
    }
    return groups
  }

  function describe(group) {
    const apps = group.map(([, app]) => app)
    const sessions = apps.flatMap((app) => Object.values(app.sessions))
    const denied = apps.find((app) => app.alwaysDeny)?.alwaysDeny
    const allowed = apps.find((app) => app.always)?.always
    const sessionAllow = sessions.find((session) => session.decision === "allow")?.identity
    const sessionDeny = sessions.find((session) => session.decision === "deny")?.identity
    const identity = denied ?? allowed ?? sessionAllow ?? sessionDeny ?? sessions[0]?.identity
    if (!identity) return null
    const state = denied ? "denied" : allowed ? "allowed" : sessionAllow ? "session" : sessionDeny ? "denied" : "ask"
    return { id: identity.id, name: identity.name, state, identity, version: hash(JSON.stringify(group)) }
  }

  function project(appGroups) {
    return appGroups.map(describe).filter(Boolean).map(({ id, name, state, version }) => ({ id, name, state, version }))
      .sort((a, b) => Number(b.state === "allowed" || b.state === "session") - Number(a.state === "allowed" || a.state === "session")
        || a.name.localeCompare(b.name, "zh-CN") || a.id.localeCompare(b.id))
  }

  function selectedGroup(document) {
    const group = groups(document).find((candidate) => candidate.some(([id]) => id === options.id))
    const row = group && describe(group)
    if (!row || row.version !== options.version || row.id !== options.id) throw stale()
    return group
  }

  function stale() {
    return failure("STALE_PERMISSION")
  }

  function failure(code, args) {
    return Object.assign(new Error(code), { code, args })
  }
}
