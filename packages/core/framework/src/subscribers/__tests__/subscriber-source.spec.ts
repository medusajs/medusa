import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { getSubscriberSource } from "../subscriber-source"

describe("getSubscriberSource", () => {
  let root: string
  let app: string

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "subscriber-source-"))
    app = join(root, "app")
    const plugin = join(app, "node_modules", "@acme", "plugin")
    const linked = join(root, "linked")
    for (const [dir, name] of [
      [app, "my-store"],
      [plugin, "@acme/plugin"],
      [linked, "@acme/linked"],
    ]) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, "package.json"), JSON.stringify({ name }))
    }
  })

  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it("is the path of a file in the application", () => {
    expect(
      getSubscriberSource(join(app, "src/subscribers/order-placed.ts"), app)
    ).toBe("src/subscribers/order-placed.ts")
  })

  it("is the name of an installed package", () => {
    expect(
      getSubscriberSource(
        join(app, "node_modules/@acme/plugin/dist/subscribers/a.js"),
        app
      )
    ).toBe("@acme/plugin")
  })

  it("is the name of a package linked from outside the application", () => {
    expect(
      getSubscriberSource(join(root, "linked/dist/subscribers/a.js"), app)
    ).toBe("@acme/linked")
  })

  it("is undefined when no package is found", () => {
    expect(
      getSubscriberSource("/nowhere-to-be-found/a.js", app)
    ).toBeUndefined()
  })
})
