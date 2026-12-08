import {
  ContainerRegistrationKeys,
  createMedusaContainer,
  FeatureFlag,
  setModuleLoader,
} from "@medusajs/utils"
import express from "express"
import fs from "fs"
import os from "os"
import path from "path"
import supertest from "supertest"
import vm from "vm"
import { configManager } from "../../config"
import { asValue } from "../../deps/awilix"
import { logger } from "../../logger"
import { config } from "../__fixtures__/mocks"
import { ApiLoader } from "../router"

jest.mock("../middlewares/ensure-publishable-api-key", () => ({
  ensurePublishableApiKeyMiddleware: (_req, _res, next) => next(),
}))

describe("ApiLoader.reloadFiles (HMR incremental reload)", () => {
  let tmpRoot: string
  let baseApiDir: string
  let appApiDir: string

  beforeEach(() => {
    FeatureFlag.setFlag("backend_hmr", true)
    tmpRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "hmr-api-")))
    baseApiDir = path.join(tmpRoot, "base-api")
    appApiDir = path.join(tmpRoot, "app-api")
    fs.mkdirSync(baseApiDir, { recursive: true })
    fs.mkdirSync(appApiDir, { recursive: true })

    // Bypass Jest's sandboxed require cache so edits to temp fixture files
    // are read fresh from disk on every reload.
    setModuleLoader({
      canLoad: (filePath) => filePath.startsWith(tmpRoot),
      import: async (filePath) => {
        const mod = { exports: {} as Record<string, unknown> }
        const code = fs.readFileSync(filePath, "utf8")
        vm.runInNewContext(
          `(function(exports, module) { ${code} })`,
          {},
          { filename: filePath }
        )(mod.exports, mod)
        return mod.exports
      },
    })
  })

  afterEach(() => {
    setModuleLoader(undefined)
    FeatureFlag.setFlag("backend_hmr", false)
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  })

  const writeFile = (filePath: string, content: string) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, content)
    delete require.cache[filePath]
  }

  const createApp = (sourceDirs: string[]) => {
    configManager.loadConfig({ projectConfig: config, baseDir: tmpRoot })

    const app = express()
    const container = createMedusaContainer()
    container.register(ContainerRegistrationKeys.LOGGER, asValue(logger))
    container.register(
      ContainerRegistrationKeys.CONFIG_MODULE,
      asValue(configManager.config)
    )

    app.use((req, _res, next) => {
      ;(req as any).scope = container.createScope()
      next()
    })

    const apiLoader = new ApiLoader({
      app,
      sourceDir: sourceDirs,
      container,
    })

    return { app, apiLoader }
  }

  const getApiRouterStack = (app: express.Express) => {
    const layer = (app.router as any).stack.find((l: any) => l.handle?.stack)
    return layer.handle.stack as any[]
  }

  it("should hot-swap an edited route handler in place without rebuilding the Express router", async () => {
    const routeFile = path.join(appApiDir, "store", "hello", "route.js")
    writeFile(
      routeFile,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ version: 1 });`
    )

    const { app, apiLoader } = createApp([baseApiDir, appApiDir])
    await apiLoader.load()

    await supertest(app).get("/store/hello").expect(200, { version: 1 })

    const layerBefore = getApiRouterStack(app).find(
      (l) => l.route?.path === "/store/hello"
    )

    writeFile(
      routeFile,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ version: 2 });`
    )
    await apiLoader.reloadFiles([{ action: "change", file: routeFile }])

    await supertest(app).get("/store/hello").expect(200, { version: 2 })

    const layerAfter = getApiRouterStack(app).find(
      (l) => l.route?.path === "/store/hello"
    )
    expect(layerAfter).toBe(layerBefore)
  })

  it("should register a newly added route file while reusing unchanged base layers", async () => {
    const baseRoute = path.join(baseApiDir, "store", "base", "route.js")
    writeFile(
      baseRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ from: "base" });`
    )

    const { app, apiLoader } = createApp([baseApiDir, appApiDir])
    await apiLoader.load()

    const baseLayerBefore = getApiRouterStack(app).find(
      (l) => l.route?.path === "/store/base"
    )

    const newRoute = path.join(appApiDir, "store", "added", "route.js")
    writeFile(
      newRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ from: "added" });`
    )
    await apiLoader.reloadFiles([{ action: "add", file: newRoute }])

    await supertest(app).get("/store/added").expect(200, { from: "added" })
    await supertest(app).get("/store/base").expect(200, { from: "base" })

    const baseLayerAfter = getApiRouterStack(app).find(
      (l) => l.route?.path === "/store/base"
    )
    expect(baseLayerAfter).toBe(baseLayerBefore)
  })

  it("should handle adding and removing HTTP methods on an existing route", async () => {
    const routeFile = path.join(appApiDir, "store", "items", "route.js")
    writeFile(
      routeFile,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ method: "get" });`
    )

    const { app, apiLoader } = createApp([appApiDir])
    await apiLoader.load()

    await supertest(app).get("/store/items").expect(200, { method: "get" })
    await supertest(app).post("/store/items").expect(404)

    writeFile(
      routeFile,
      `exports.AUTHENTICATE = false;
       exports.GET = (_req, res) => res.json({ method: "get-v2" });
       exports.POST = (_req, res) => res.json({ method: "post" });`
    )
    await apiLoader.reloadFiles([{ action: "change", file: routeFile }])

    await supertest(app).get("/store/items").expect(200, { method: "get-v2" })
    await supertest(app).post("/store/items").expect(200, { method: "post" })

    writeFile(
      routeFile,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ method: "get-v3" });`
    )
    await apiLoader.reloadFiles([{ action: "change", file: routeFile }])

    await supertest(app).get("/store/items").expect(200, { method: "get-v3" })
    await supertest(app).post("/store/items").expect(404)
  })

  it("should restore an overridden base route when the overriding app route is deleted", async () => {
    const baseRoute = path.join(baseApiDir, "store", "products", "route.js")
    const appRoute = path.join(appApiDir, "store", "products", "route.js")
    writeFile(
      baseRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ source: "core" });`
    )
    writeFile(
      appRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ source: "app" });`
    )

    const { app, apiLoader } = createApp([baseApiDir, appApiDir])
    await apiLoader.load()

    await supertest(app).get("/store/products").expect(200, { source: "app" })

    fs.unlinkSync(appRoute)
    delete require.cache[appRoute]
    await apiLoader.reloadFiles([{ action: "unlink", file: appRoute }])

    await supertest(app).get("/store/products").expect(200, { source: "core" })
  })

  it("should reload middlewares.js when it changes", async () => {
    const routeFile = path.join(appApiDir, "store", "mw-test", "route.js")
    const mwFile = path.join(appApiDir, "middlewares.js")
    writeFile(
      routeFile,
      `exports.AUTHENTICATE = false; exports.GET = (req, res) => res.json({ header: res.getHeader("x-custom") || null });`
    )
    writeFile(
      mwFile,
      `module.exports = { default: { routes: [{ matcher: "/store/mw-test", middlewares: [(_req, res, next) => { res.setHeader("x-custom", "v1"); next() }] }] } };`
    )

    const { app, apiLoader } = createApp([appApiDir])
    await apiLoader.load()

    await supertest(app).get("/store/mw-test").expect(200, { header: "v1" })

    writeFile(
      mwFile,
      `module.exports = { default: { routes: [{ matcher: "/store/mw-test", middlewares: [(_req, res, next) => { res.setHeader("x-custom", "v2"); next() }] }] } };`
    )
    await apiLoader.reloadFiles([{ action: "change", file: mwFile }])

    await supertest(app).get("/store/mw-test").expect(200, { header: "v2" })
  })

  it("should serve 500 on a broken route while keeping other routes alive, and hot-swap back on fix", async () => {
    const goodRoute = path.join(appApiDir, "store", "good", "route.js")
    const flakyRoute = path.join(appApiDir, "store", "flaky", "route.js")
    writeFile(
      goodRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ ok: true });`
    )
    writeFile(
      flakyRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ v: 1 });`
    )

    const { app, apiLoader } = createApp([appApiDir])
    await apiLoader.load()

    await supertest(app).get("/store/flaky").expect(200, { v: 1 })

    // Introduce a syntax error in flakyRoute
    writeFile(flakyRoute, `exports.GET = (`)
    await expect(
      apiLoader.reloadFiles([{ action: "change", file: flakyRoute }])
    ).rejects.toThrow()

    // Unrelated route keeps working; broken route returns 500 instead of stale v1
    await supertest(app).get("/store/good").expect(200, { ok: true })
    await supertest(app).get("/store/flaky").expect(500)

    // Fix the syntax error -> hot-swaps back to 200 immediately
    writeFile(
      flakyRoute,
      `exports.AUTHENTICATE = false; exports.GET = (_req, res) => res.json({ v: 2 });`
    )
    await apiLoader.reloadFiles([{ action: "change", file: flakyRoute }])

    await supertest(app).get("/store/flaky").expect(200, { v: 2 })
  })
})
