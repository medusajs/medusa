import { compile, CompileOptions } from "@mdx-js/mdx"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import remarkFrontmatter from "remark-frontmatter"
import { VFile } from "vfile"

type Options = CompileOptions & {
  cwd?: string
  /**
   * The page's path relative to `cwd`.
   */
  page?: string
  data?: Record<string, unknown>
}

/**
 * Compiles MDX content the same way as the docs apps and returns the output.
 */
export const compileMdx = async (
  content: string,
  { cwd, page, data, remarkPlugins = [], ...options }: Options
) => {
  const file = new VFile({
    value: content,
    data,
    ...(cwd && { cwd }),
    ...(page && { path: path.join(cwd || "", page) }),
  })
  return String(
    await compile(file, {
      jsx: true,
      format: "mdx",
      remarkPlugins: [remarkFrontmatter, ...(remarkPlugins || [])],
      ...options,
    })
  )
}

export const createProject = (files: Record<string, string>) => {
  const root = mkdtempSync(path.join(tmpdir(), "remark-rehype-plugins-"))
  Object.entries(files).forEach(([file, content]) => {
    const filePath = path.join(root, file)
    mkdirSync(path.dirname(filePath), { recursive: true })
    writeFileSync(filePath, content)
  })

  return { root, cleanup: () => rmSync(root, { recursive: true }) }
}
