import path from "path"
import { fileURLToPath } from "url"
import type { UnistTree } from "types"
import { VFile } from "vfile"
import { describe, expect, it } from "vitest"
import { brokenLinkCheckerPlugin } from "../broken-link-checker.js"

const cwd = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "__fixtures__"
)

const checkLink = async (href: string) => {
  const tree = {
    type: "root",
    children: [
      { type: "element", tagName: "a", properties: { href }, children: [] },
    ],
  } as unknown as UnistTree
  const file = new VFile({
    cwd,
    path: path.join(cwd, "app", "recipes", "page.mdx"),
  })

  await brokenLinkCheckerPlugin({ crossProjects: {} })(tree, file, () => {})
}

describe("brokenLinkCheckerPlugin", () => {
  it.each(["../customer/", "../customer", "./customer", "../customer/#a"])(
    "rejects the relative link %s without page.mdx",
    async (href) => {
      await expect(checkLink(href)).rejects.toThrow(
        "Relative links must end with page.mdx"
      )
    }
  )

  it.each([
    "../customer/page.mdx",
    "../customer/page.mdx#section",
    "/customer",
    "#section",
    "..",
    "https://medusajs.com",
  ])("accepts %s", async (href) => {
    await expect(checkLink(href)).resolves.toBeUndefined()
  })

  it("rejects a page.mdx link to a missing page", async () => {
    await expect(checkLink("../missing/page.mdx")).rejects.toThrow(
      "Broken link found!"
    )
  })
})
