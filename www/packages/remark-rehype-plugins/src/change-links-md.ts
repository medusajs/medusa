import { UnistNode, UnistTree } from "types"
import { Transformer } from "unified"

export const changeLinksToHtmlMdPlugin = (): Transformer => {
  return async (tree) => {
    const { visit } = await import("unist-util-visit")

    visit(tree as UnistTree, ["link"], (node: UnistNode) => {
      if (
        !node.url?.startsWith("https://docs.medusajs.com") ||
        node.url.includes("/api/store") ||
        node.url.includes("/api/admin")
      ) {
        return
      }

      const [pageUrl] = node.url.split(/[?#]/)
      const suffix = node.url.slice(pageUrl.length)

      if (pageUrl.endsWith("index.html.md")) {
        return
      }

      node.url = `${pageUrl.replace(/\/$/, "")}/index.html.md${suffix}`
    })
  }
}
