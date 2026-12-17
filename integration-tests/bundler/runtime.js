const assert = require("node:assert/strict")
const { execFileSync, spawn } = require("node:child_process")
const { randomBytes } = require("node:crypto")
const { once } = require("node:events")
const fs = require("node:fs")
const net = require("node:net")
const path = require("node:path")
const { setTimeout: delay } = require("node:timers/promises")
const { Client } = require("pg")

const host = "127.0.0.1"

function entries(file) {
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).sort()
}

async function port() {
  const socket = net.createServer().listen(0, host)
  await once(socket, "listening")
  const value = socket.address().port
  socket.close()
  await once(socket, "close")
  return value
}

async function withRedis(home, run) {
  const redisPort = await port()
  const password = randomBytes(20).toString("hex")
  const config = path.join(home, "redis.conf")
  fs.writeFileSync(
    config,
    `bind ${host}\nport ${redisPort}\nrequirepass ${password}\nsave ""\n`,
    { mode: 0o600 }
  )
  const child = spawn("redis-server", [config], {
    cwd: home,
    env: { PATH: process.env.PATH, HOME: home },
    stdio: ["ignore", "pipe", "inherit"],
  })
  const closed = once(child, "close")
  let log = ""
  child.stdout.on("data", (chunk) => {
    log = (log + chunk).slice(-2000)
  })
  try {
    const deadline = Date.now() + 10000
    while (!log.includes("Ready to accept connections")) {
      if (Date.now() > deadline || child.exitCode !== null) {
        throw new Error(`Redis startup failed: ${log}`)
      }
      await Promise.race([delay(50), closed])
    }
    return await run(`redis://:${password}@${host}:${redisPort}`)
  } finally {
    child.kill("SIGTERM")
    await closed
  }
}

async function withPostgres(home, run) {
  const data = path.join(home, "pg")
  const password = randomBytes(20).toString("hex")
  const pwfile = path.join(home, "password")
  fs.writeFileSync(pwfile, password, { mode: 0o600 })
  const options = {
    env: { PATH: process.env.PATH, HOME: home, LC_ALL: "C" },
    timeout: 30000,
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
    options
  )
  const dbPort = await port()
  const control = (...args) =>
    execFileSync("pg_ctl", ["-D", data, "-w", ...args], options)
  control(
    "start",
    "-l",
    path.join(home, "pg.log"),
    "-o",
    `-h ${host} -p ${dbPort} -c unix_socket_directories=''`
  )
  try {
    return await run(
      `postgres://fixture:${password}@${host}:${dbPort}/postgres`
    )
  } finally {
    control("stop", "-m", "fast")
  }
}

async function schema(connectionString) {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const { rows } = await client.query(`
      SELECT table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, column_name
    `)
    assert.ok(rows.some((row) => row.table_name === "product"))
    return rows
  } finally {
    await client.end()
  }
}

async function exerciseRecovery(request) {
  const submit = (id) =>
    request("/recovery", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ additional_data: { id } }),
    })
  const invalid = await submit("unknown")
  assert.equal(invalid.status, 422)
  assert.deepEqual(await invalid.json(), { reason: "invalid recovery input" })

  const failed = await submit("fail")
  assert.equal(failed.status, 200)
  const failure = await failed.json()
  assert.equal(failure.failed, true)
  const rollback = [
    "reserve:fail",
    "confirm:fail",
    "confirm:fail",
    "release:fail",
  ]
  assert.deepEqual(failure.history, rollback)

  const recovered = await submit("retry")
  assert.equal(recovered.status, 200)
  assert.deepEqual(await recovered.json(), {
    failed: false,
    result: "retry",
    history: [...rollback, "reserve:retry", "confirm:retry", "confirm:retry"],
  })
}

async function exerciseDeployment(request) {
  const resources = await request("/resources")
  assert.equal(resources.status, 200)
  assert.deepEqual(await resources.json(), {
    names: ["data.bin", "note.txt"],
    text: "hello",
    bytes: "00ff80",
    encoding: "aGVsbG8=",
    size: 3,
    missing: true,
  })

  const response = await request("/parity?resource=sample.bin")
  assert.equal(response.status, 200)
  const { initialization, ...dependencies } = await response.json()
  assert.deepEqual(dependencies, {
    environment: "runtime",
    resource: "00ff80",
    circular: "ab",
    versions: ["1.0.0", "2.0.0"],
    workspace: "linked",
    native: "body{color:red}",
    nativeVersions: ["1.0.0", "1.0.0"],
    dynamicImport: "a",
    conditionalExports: ["commonjs", "esm"],
  })
  return initialization
}

async function exerciseApp(request) {
  for (const attempt of ["cold", "warm"]) {
    const checkout = await request("/checkout", { method: "POST" })
    const body = await checkout.text()
    assert.equal(checkout.status, 400, `${attempt} checkout: ${body}`)
    assert.deepEqual(JSON.parse(body), {
      type: "not_allowed",
      message: "Gold membership required",
    })
  }
  assert.equal((await request("/identity")).status, 401)
  const registration = await request("/auth/customer/emailpass/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "customer@fixture.test",
      password: "example-password",
    }),
  })
  assert.equal(registration.status, 200)
  const { token } = await registration.json()
  const identity = await request("/identity", {
    headers: { authorization: `Bearer ${token}` },
  })
  assert.deepEqual(await identity.json(), { actor: "customer" })
  const plugin = await request("/plugin")
  assert.equal(await plugin.json(), "plugin")
  assert.equal(plugin.headers.get("x-points-per-unit"), "2")
  await exerciseRecovery(request)
  return exerciseDeployment(request)
}

async function exercise(url, mode, settings, extended) {
  const request = (route, options) =>
    fetch(url + route, {
      ...options,
      signal: AbortSignal.timeout(10000),
    })
  if (mode === "worker") {
    assert.equal((await request("/exercise?id=worker")).status, 404)
    return
  }
  assert.equal((await request("/admin/products")).status, 401)
  if (!extended) {
    return
  }
  // Only repeat the checks that depend on the worker mode.
  const initialization =
    mode === "shared" ? await exerciseApp(request) : undefined
  const asynchronous = []
  for (const id of ["one", "two"]) {
    const response = await request(`/exercise?id=${id}`)
    assert.equal(response.status, 200)
    const { order, result, enabled } = await response.json()
    assert.equal(enabled, mode === "shared")
    assert.deepEqual(order, ["first", "second"])
    assert.equal(result.id, id)
    assert.equal(result.value, "runtime")
    assert.match(result.fileUrl, /^http:\/\/fixture\.test\/uploads\//)
    assert.equal(result.contents, "fixture")
    asynchronous.push(result.asynchronous)
  }
  for (
    let i = 0;
    i < 100 &&
    [settings.EVENT_LOG, settings.PLUGIN_LOG].some(
      (file) => entries(file).length < 2
    );
    i++
  ) {
    await delay(50)
  }
  return { asynchronous, initialization }
}

async function serve(cwd, args, env, mode, run) {
  const httpPort = await port()
  const url = `http://${host}:${httpPort}`
  const jobLog = path.join(env.HOME, `${mode}.job`)
  const traceLog = path.join(env.HOME, `${mode}.trace`)
  const lifecycleLog = path.join(env.HOME, `${mode}.lifecycle`)
  fs.writeFileSync(jobLog, "")
  fs.writeFileSync(traceLog, "")
  const child = spawn(process.execPath, [...args, "start"], {
    cwd,
    env: {
      ...env,
      PORT: String(httpPort),
      HOST: host,
      MEDUSA_WORKER_MODE: mode,
      MEDUSA_FF_PARITY: String(mode === "shared"),
      JOB_LOG: jobLog,
      TRACE_LOG: traceLog,
      LIFECYCLE_LOG: lifecycleLog,
      OTEL_METRICS_EXPORTER: "none",
      OTEL_LOGS_EXPORTER: "none",
    },
    stdio: ["ignore", "pipe", "pipe"],
  })
  const closed = once(child, "close")
  let log = ""
  const capture = (chunk) => {
    log = (log + chunk).slice(-6000)
  }
  child.stdout.on("data", capture)
  child.stderr.on("data", capture)
  try {
    const deadline = Date.now() + 60000
    while (true) {
      if (
        child.exitCode !== null ||
        child.signalCode ||
        Date.now() > deadline
      ) {
        throw new Error(`Failed to start ${mode}`)
      }
      const health = await fetch(`${url}/health`, {
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined)
      if (health?.ok && (await health.text()) === "OK") {
        break
      }
      await delay(100)
    }
    const result = await run(url)
    const extended = env.FIXTURE_PROFILE === "extended"
    const runsJob = extended && mode !== "server"
    if (runsJob) {
      for (let i = 0; i < 100 && !entries(jobLog).length; i++) {
        await delay(50)
      }
    }
    child.kill("SIGTERM")
    const timer = setTimeout(() => child.kill("SIGKILL"), 15000)
    try {
      assert.deepEqual(await closed, [0, null])
    } finally {
      clearTimeout(timer)
    }
    assert.deepEqual(entries(jobLog), runsJob ? ["ran"] : [], `${mode} job`)
    if (extended) {
      assert.equal(
        fs.readFileSync(lifecycleLog, "utf8"),
        "initialize\nloader\nstart\nprepare\nshutdown\n",
        `${mode} lifecycle`
      )
      const spans = mode === "worker" ? [] : ["exercise", "exercise"]
      assert.deepEqual(
        entries(traceLog),
        [...spans, "registered", "shutdown"],
        `${mode} instrumentation`
      )
    }
    return result
  } catch (error) {
    child.kill("SIGKILL")
    await closed
    throw new Error(`${mode}: ${error.message}\n${log}`, { cause: error })
  }
}

async function exerciseModes(cwd, args, env, extended) {
  const results = {}
  const split = !!env.REDIS_URL
  const modes = !extended
    ? ["shared"]
    : split
      ? ["shared", "server"]
      : ["shared", "server", "worker"]
  for (const mode of modes) {
    const events = path.join(env.HOME, `${mode}.events`)
    const plugin = path.join(env.HOME, `${mode}.plugin`)
    fs.writeFileSync(plugin, "")
    const hooks = path.join(env.HOME, `${mode}.hooks`)
    fs.writeFileSync(events, "")
    fs.writeFileSync(hooks, "")
    const settings = {
      ...env,
      EVENT_LOG: events,
      HOOK_LOG: hooks,
      PLUGIN_LOG: plugin,
    }
    const start = () =>
      serve(cwd, args, settings, mode, (url) =>
        exercise(url, mode, settings, extended)
      )
    const paired = split && mode === "server"
    results[mode] = paired
      ? await serve(cwd, args, settings, "worker", async (workerUrl) => {
          await exercise(workerUrl, "worker", settings, extended)
          return start()
        })
      : await start()
    const expected = extended && mode !== "worker" ? ["one", "two"] : []
    assert.deepEqual(entries(hooks), expected, `${mode} workflow hooks`)
    const consumer = paired ? "worker" : mode
    const deliveries = expected.map((id) => `${consumer}:${id}`)
    assert.deepEqual(entries(events), deliveries, `${mode} subscribers`)
    assert.deepEqual(
      entries(plugin),
      deliveries.map((delivery) => `${delivery}:20`),
      `${mode} plugin workflow`
    )
  }
  return results
}

exports.withPostgres = withPostgres
exports.withRedis = withRedis
exports.serve = serve

exports.runtime = async function runtime(cwd, scratch, bundled, extended) {
  const home = fs.mkdtempSync(path.join(scratch, "runtime-"))
  return withPostgres(home, async (databaseUrl) => {
    const env = {
      HOME: home,
      TMPDIR: home,
      PATH: process.env.PATH,
      DATABASE_URL: databaseUrl,
      NODE_ENV: "production",
      MEDUSA_DISABLE_TELEMETRY: "true",
      FIXTURE_VALUE: "runtime",
      FIXTURE_PROFILE: extended ? "extended" : "minimal",
      MIGRATION_LOG: path.join(home, "migration.log"),
      FIXTURE_FILES: path.join(home, "uploads"),
    }
    const args = ["--no-global-search-paths"]
    if (bundled) {
      args.push(
        "--permission",
        `--allow-fs-read=${scratch}`,
        `--allow-fs-write=${scratch}`,
        "--allow-addons",
        "medusa-bundle.js"
      )
    } else {
      fs.copyFileSync(
        path.join(__dirname, "plain.js"),
        path.join(cwd, "plain.js")
      )
      args.push("plain.js")
    }
    const migrate = (...command) => {
      try {
        execFileSync(process.execPath, [...args, ...command], {
          cwd,
          env,
          timeout: 120000,
          stdio: ["ignore", "pipe", "inherit"],
        })
      } catch (error) {
        throw new Error(
          `${error.message}\n${error.stdout?.toString().slice(-4000)}`,
          { cause: error }
        )
      }
    }
    let migrated
    for (let pass = 0; pass < 2; pass++) {
      migrate(
        "db:migrate",
        "--skip-scripts",
        "--skip-search",
        "--execute-safe-links"
      )
      if (extended) {
        migrate("db:migrate:scripts")
        assert.deepEqual(entries(env.MIGRATION_LOG), ["app", "plugin"])
      }
      const current = await schema(databaseUrl)
      migrated ??= current
      assert.deepEqual(current, migrated)
    }
    const observations =
      process.env.BUNDLER_REDIS === "1"
        ? await withRedis(home, (redisUrl) =>
            exerciseModes(cwd, args, { ...env, REDIS_URL: redisUrl }, extended)
          )
        : await exerciseModes(cwd, args, env, extended)
    return { migrated, ...observations }
  })
}
