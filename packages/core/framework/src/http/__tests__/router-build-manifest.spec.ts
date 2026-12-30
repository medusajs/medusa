import {
  resetDeferredLoadLog,
  setBuildManifest,
  setDeferredLoadLogger,
} from "@medusajs/utils"
import { resolve } from "path"
import { createServer } from "../__fixtures__/server"

jest.setTimeout(30000)

/**
 * A build manifest describing a fixture's middlewares file, with its one
 * route's `additionalDataValidator` deferred
 */
const manifestFor = (rootDir: string) => ({
  middlewares: {
    [resolve(rootDir, "middlewares.ts")]: {
      routes: [
        {
          matcher: "/things",
          methods: ["POST"],
          middlewareArity: [],
          additionalDataValidator: true,
        },
      ],
    },
  },
})

describe("ApiLoader with a build manifest", () => {
  const deferredLoadLogger = { error: jest.fn() }

  beforeEach(() => {
    setDeferredLoadLogger(deferredLoadLogger)
    resetDeferredLoadLog()
    deferredLoadLogger.error.mockReset()
  })

  afterEach(() => {
    setBuildManifest(undefined)
    setDeferredLoadLogger(console)
  })

  it("loads a deferred additionalDataValidator on the first matching request", async () => {
    const rootDir = resolve(
      __dirname,
      "../__fixtures__/routers-deferred-validator"
    )
    setBuildManifest(manifestFor(rootDir))
    const { request } = await createServer(rootDir)

    const valid = await request("POST", "/things", {
      payload: { additional_data: { brand: "acme" } },
    })
    expect(valid.status).toBe(200)
    expect(valid.body).toEqual({ hasValidator: true, valid: true })

    const invalid = await request("POST", "/things", {
      payload: { additional_data: { brand: 1 } },
    })
    expect(invalid.status).toBe(200)
    expect(invalid.body).toEqual({ hasValidator: true, valid: false })
  })

  it("answers a generic 500 while the middlewares file fails to load", async () => {
    const rootDir = resolve(
      __dirname,
      "../__fixtures__/routers-deferred-validator-broken"
    )
    setBuildManifest(manifestFor(rootDir))
    // The manifest describes the file, so boot doesn't import it
    const { request } = await createServer(rootDir)

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await request("POST", "/things", {
        payload: { additional_data: { brand: "acme" } },
      })
      expect(res.status).toBe(500)
      expect(res.body).toEqual({
        code: "unknown_error",
        type: "unknown_error",
        message: "An unknown error occurred.",
      })
    }

    // Logged in full once, without reaching the response
    expect(deferredLoadLogger.error).toHaveBeenCalledWith(
      expect.stringContaining("deferred_load_failed")
    )
    expect(JSON.stringify(deferredLoadLogger.error.mock.calls)).toContain(
      "middlewares file failed to load"
    )
  })
})
