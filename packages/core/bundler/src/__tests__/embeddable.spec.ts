import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { isEmbeddable } from "../packages"

describe("files embedded in the bundle", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "bundler-embeddable-"))
  const linkedPlugin = path.join(dir, "linked-plugin")
  const secret = path.join(dir, "secrets", "db-ca.pem")
  const nodeModulesPackageJson = path.join(
    dir,
    "node_modules",
    "some-plugin",
    "package.json"
  )

  beforeAll(() => {
    mkdirSync(path.dirname(secret), { recursive: true })
    mkdirSync(path.dirname(nodeModulesPackageJson), { recursive: true })
    mkdirSync(linkedPlugin, { recursive: true })
    writeFileSync(secret, "-----BEGIN CERTIFICATE-----")
    writeFileSync(nodeModulesPackageJson, "{}")
  })

  it("doesn't embed a file read outside node_modules and bundled packages", () => {
    expect(isEmbeddable(secret, [linkedPlugin])).toBe(false)
    expect(isEmbeddable("/run/secrets/db-ca.pem", [])).toBe(false)
  })

  it("embeds the package.json of an installed package", () => {
    expect(isEmbeddable(nodeModulesPackageJson, [])).toBe(true)
  })

  it("embeds files inside the root of a bundled package", () => {
    expect(
      isEmbeddable(path.join(linkedPlugin, "package.json"), [linkedPlugin])
    ).toBe(true)
  })

  it("doesn't match a folder that only shares a prefix with a package root", () => {
    expect(isEmbeddable(linkedPlugin + "-other/secret", [linkedPlugin])).toBe(
      false
    )
  })

  it("doesn't embed paths traversing out of node_modules or a package root", () => {
    expect(
      isEmbeddable(
        path.join(dir, "node_modules", "..", "secrets", "db-ca.pem"),
        []
      )
    ).toBe(false)
    expect(
      isEmbeddable(
        path.join(linkedPlugin, "..", "secrets", "db-ca.pem"),
        [linkedPlugin]
      )
    ).toBe(false)
  })

  it("doesn't embed a symlink pointing outside a package root", () => {
    const link = path.join(linkedPlugin, "escaped.pem")
    symlinkSync(secret, link)
    expect(isEmbeddable(link, [linkedPlugin])).toBe(false)
  })
})
