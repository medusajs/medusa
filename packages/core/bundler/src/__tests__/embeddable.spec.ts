import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "fs"
import os from "os"
import path from "path"
import { isEmbeddable, isProjectOrAppDir } from "../packages"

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
      isEmbeddable(path.join(linkedPlugin, "..", "secrets", "db-ca.pem"), [
        linkedPlugin,
      ])
    ).toBe(false)
  })

  it("doesn't embed a symlink pointing outside a package root", () => {
    const link = path.join(linkedPlugin, "escaped.pem")
    symlinkSync(secret, link)
    expect(isEmbeddable(link, [linkedPlugin])).toBe(false)
  })
})

describe("folders that are never a bundled package's root", () => {
  const directory = path.join(path.sep, "work", "project")
  const outDir = path.join(directory, ".medusa", "server")
  const is = (dir: string) => isProjectOrAppDir(dir, { outDir, directory })

  it("matches the project, the compiled app and what is between them", () => {
    expect(is(directory)).toBe(true)
    expect(is(outDir)).toBe(true)
    expect(is(path.join(outDir, "src", "modules", "blog"))).toBe(true)
    expect(is(path.join(directory, ".medusa"))).toBe(true)
    // A monorepo's root, above the project
    expect(is(path.join(path.sep, "work"))).toBe(true)
  })

  it("doesn't match packages installed in or next to the project", () => {
    expect(is(path.join(directory, "node_modules", "some-plugin"))).toBe(false)
    expect(is(path.join(path.sep, "work", "linked-plugin"))).toBe(false)
    expect(is(path.join(path.sep, "work", "project-other"))).toBe(false)
  })

  it("keeps a secret in the project out when a project file is bundled", () => {
    // The roots the bundler derives from a registry holding a project file
    const roots = [
      directory,
      path.join(directory, "node_modules", "plugin"),
    ].filter((root) => !is(root))

    expect(isEmbeddable(path.join(directory, "certs", "ca.pem"), roots)).toBe(
      false
    )
  })
})
