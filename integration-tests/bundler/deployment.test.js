const assert = require("node:assert/strict")
const { execFileSync, spawn } = require("node:child_process")
const { once } = require("node:events")
const fs = require("node:fs")
const net = require("node:net")
const os = require("node:os")
const path = require("node:path")
const { test } = require("node:test")
const { setTimeout: delay } = require("node:timers/promises")
const { installMedusa } = require("./install-medusa")

const host = "127.0.0.1"

async function port() {
  const server = net.createServer().listen(0, host)
  await once(server, "listening")
  const { port } = server.address()
  server.close()
  await once(server, "close")
  return port
}

function build(project, deployment) {
  const server = path.join(project, ".medusa/server")
  fs.cpSync(path.join(__dirname, "fixture"), server, { recursive: true })
  fs.writeFileSync(
    path.join(server, "package.json"),
    JSON.stringify({ name: "fixture" })
  )
  fs.writeFileSync(path.join(project, "tsconfig.json"), "{}")
  installMedusa(project)

  const plugin = path.join(project, "node_modules/fixture-theme")
  const route = path.join(plugin, ".medusa/server/src/api/theme")
  fs.mkdirSync(route, { recursive: true })
  fs.writeFileSync(
    path.join(plugin, "package.json"),
    JSON.stringify({ name: "fixture-theme", version: "1.0.0" })
  )
  for (const file of ["index.js", "theme.css", "route.js"]) {
    fs.copyFileSync(
      path.join(__dirname, "plugin", file),
      path.join(file === "route.js" ? route : plugin, file)
    )
  }

  // Use the workspace's platform-specific Lightning CSS binary as a local addon.
  require("lightningcss")
  const binding = Object.keys(require.cache).find(
    (file) => file.includes("lightningcss") && file.endsWith(".node")
  )
  assert.ok(binding, "Missing Lightning CSS binding")
  const addon = path.join(project, "node_modules/fixture-css")
  fs.mkdirSync(addon)
  fs.writeFileSync(
    path.join(addon, "package.json"),
    JSON.stringify({
      name: "fixture-css",
      version: "1.0.0",
      main: "binding.node",
    })
  )
  fs.copyFileSync(binding, path.join(addon, "binding.node"))

  execFileSync(process.execPath, [path.join(__dirname, "build.js")], {
    cwd: project,
    env: {
      PATH: process.env.PATH,
      HOME: path.dirname(deployment),
      NODE_ENV: "production",
      MEDUSA_DISABLE_TELEMETRY: "true",
    },
    timeout: 180000,
    stdio: "inherit",
  })
  fs.cpSync(server, deployment, { recursive: true, verbatimSymlinks: true })
}

test("the relocated bundle serves a plugin theme after migration", async (t) => {
  const root = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "deployment-")
  )
  let stopDatabase = null
  t.after(() => {
    stopDatabase?.()
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  })
  const cwd = path.join(root, "server")
  const project = fs.mkdtempSync(path.join(__dirname, "../../.deploy-"))
  try {
    build(project, cwd)
  } finally {
    fs.rmSync(project, { recursive: true, force: true })
  }

  const dbPort = await port()
  const data = path.join(root, "pg")
  const password = require("node:crypto").randomBytes(20).toString("hex")
  const pwfile = path.join(root, "password")
  fs.writeFileSync(pwfile, password, { mode: 0o600 })
  const pg = {
    timeout: 30000,
    env: { PATH: process.env.PATH, HOME: root, LC_ALL: "C" },
  }
  execFileSync(
    "initdb",
    [
      "-D",
      data,
      "-U",
      "fixture",
      "-E",
      "UTF8",
      "-A",
      "scram-sha-256",
      `--pwfile=${pwfile}`,
    ],
    pg
  )
  const control = (...args) =>
    execFileSync("pg_ctl", ["-D", data, "-w", ...args], pg)
  control(
    "start",
    "-l",
    path.join(root, "pg.log"),
    "-o",
    `-h ${host} -p ${dbPort} -c unix_socket_directories=''`
  )
  stopDatabase = () => control("stop", "-m", "fast")

  const args = [
    "--no-global-search-paths",
    "--permission",
    `--allow-fs-read=${cwd}`,
    `--allow-fs-write=${cwd}`,
    "--allow-addons",
    "medusa-bundle.js",
  ]
  const env = {
    HOME: cwd,
    TMPDIR: cwd,
    PATH: process.env.PATH,
    NODE_ENV: "production",
    MEDUSA_DISABLE_TELEMETRY: "true",
    DATABASE_URL: `postgres://fixture:${password}@${host}:${dbPort}/postgres`,
    HOST: host,
    PORT: String(await port()),
    THEME_COLOR: "red",
  }
  // Launch scripts explicitly so both commands inherit the same file restrictions.
  const migrate = (...command) =>
    execFileSync(process.execPath, [...args, ...command], {
      cwd,
      env,
      timeout: 120000,
      stdio: ["ignore", "pipe", "inherit"],
    })
  migrate(
    "db:migrate",
    "--skip-scripts",
    "--skip-search",
    "--execute-safe-links"
  )
  migrate("db:migrate:scripts")
  const child = spawn(process.execPath, [...args, "start"], {
    cwd,
    env,
    stdio: "inherit",
  })
  const closed = once(child, "close")
  const url = `http://${host}:${env.PORT}`
  try {
    const deadline = Date.now() + 60000
    while (true) {
      assert.equal(child.exitCode, null, "Server exited before startup")
      assert.ok(Date.now() < deadline, "Server startup timed out")
      const health = await fetch(`${url}/health`, {
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined)
      if (health?.ok) {
        break
      }
      await delay(100)
    }
    const response = await fetch(`${url}/theme`, {
      signal: AbortSignal.timeout(10000),
    })
    assert.equal(response.status, 200)
    assert.equal(await response.text(), "body{color:red}")
  } finally {
    child.kill("SIGTERM")
    const timer = setTimeout(() => child.kill("SIGKILL"), 15000)
    await closed
    clearTimeout(timer)
  }
  assert.equal(child.exitCode, 0)
})
