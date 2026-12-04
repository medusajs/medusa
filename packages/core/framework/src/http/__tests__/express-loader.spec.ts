import express from "express"
import fs from "fs/promises"
import { AddressInfo } from "net"
import os from "os"
import path from "path"
import { HttpSecurityHeadersOptions } from "../../config"
import {
  applySecurityHeaders,
  isHealthCheck,
  resolveSessionCookieSecurity,
  serveStaticFiles,
} from "../express-loader"
import { MedusaRequest } from "../types"

describe("resolveSessionCookieSecurity", () => {
  it("returns insecure, no SameSite outside of production/staging", () => {
    expect(
      resolveSessionCookieSecurity({ isProduction: false, isStaging: false })
    ).toEqual({ sameSite: false, secure: false })
  })

  it("returns sameSite=lax + secure in production", () => {
    expect(
      resolveSessionCookieSecurity({ isProduction: true, isStaging: false })
    ).toEqual({ sameSite: "lax", secure: true })
  })

  it("returns sameSite=lax + secure in staging", () => {
    expect(
      resolveSessionCookieSecurity({ isProduction: false, isStaging: true })
    ).toEqual({ sameSite: "lax", secure: true })
  })

  it("never returns sameSite=none — that would allow cross-site cookies on POST and reintroduce CSRF", () => {
    const envs = [
      { isProduction: true, isStaging: false },
      { isProduction: false, isStaging: true },
      { isProduction: true, isStaging: true },
      { isProduction: false, isStaging: false },
    ]

    for (const env of envs) {
      const { sameSite } = resolveSessionCookieSecurity(env)
      expect(sameSite).not.toBe("none")
    }
  })
})

describe("applySecurityHeaders", () => {
  async function getHeaders(options?: HttpSecurityHeadersOptions) {
    const app = express()
    applySecurityHeaders(app, options)
    app.get("/", (_req, res) => {
      res.json({})
    })

    const server = app.listen(0)
    try {
      const { port } = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${port}/`)
      return response.headers
    } finally {
      server.close()
    }
  }

  it("sets security headers and hides the X-Powered-By header", async () => {
    const headers = await getHeaders()

    expect(headers.get("x-powered-by")).toBeNull()
    expect(headers.get("x-content-type-options")).toBe("nosniff")
    expect(headers.get("x-frame-options")).toBe("SAMEORIGIN")
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'self'"
    )
  })

  it("allows the configured frame ancestors and drops X-Frame-Options", async () => {
    const headers = await getHeaders({
      frameAncestors: ["'self'", "https://dashboard.example.com"],
    })

    expect(headers.get("x-frame-options")).toBeNull()
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'self' https://dashboard.example.com"
    )
  })

  it("skips the security headers when disabled", async () => {
    const headers = await getHeaders({ enabled: false })

    expect(headers.get("x-powered-by")).toBeNull()
    expect(headers.get("x-content-type-options")).toBeNull()
    expect(headers.get("x-frame-options")).toBeNull()
    expect(headers.get("content-security-policy")).toBeNull()
  })
})

describe("serveStaticFiles", () => {
  let staticDir: string

  beforeAll(async () => {
    staticDir = await fs.mkdtemp(path.join(os.tmpdir(), "medusa-static-"))
    await fs.writeFile(
      path.join(staticDir, "page.html"),
      "<script>alert(1)</script>"
    )
  })

  afterAll(async () => {
    await fs.rm(staticDir, { recursive: true, force: true })
  })

  async function getHeaders(options?: HttpSecurityHeadersOptions) {
    const app = express()
    applySecurityHeaders(app, options)
    serveStaticFiles(app, staticDir)

    const server = app.listen(0)
    try {
      const { port } = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${port}/static/page.html`)
      expect(response.status).toBe(200)
      return response.headers
    } finally {
      server.close()
    }
  }

  it("serves files in a sandbox so uploaded HTML can't run scripts", async () => {
    const headers = await getHeaders()

    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'self', default-src 'none'; style-src 'unsafe-inline'; sandbox"
    )
  })

  it("sandboxes files when the security headers are disabled", async () => {
    const headers = await getHeaders({ enabled: false })

    expect(headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    )
  })
})

describe("isHealthCheck", () => {
  it("matches the root health endpoint", () => {
    expect(isHealthCheck({ originalUrl: "/health" } as MedusaRequest)).toBe(
      true
    )
  })

  it("ignores the query string", () => {
    expect(
      isHealthCheck({ originalUrl: "/health?foo=bar" } as MedusaRequest)
    ).toBe(true)
  })

  it("does not match health paths under a mounted namespace", () => {
    for (const originalUrl of [
      "/admin/health",
      "/store/health",
      "/auth/health",
    ]) {
      expect(isHealthCheck({ originalUrl } as MedusaRequest)).toBe(false)
    }
  })
})
