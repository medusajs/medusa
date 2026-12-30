import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import {
  Application,
  ProjectReflection,
  RendererEvent,
  TypeDocOptions,
} from "typedoc"
import type { DocBlock, DocPage, FormattingOptionType } from "types"
import { fileURLToPath } from "url"
import { afterAll } from "vitest"
import { load, MarkdownTheme, MedusaRouter } from "../index.js"

const TSDOC_CONFIG_PATH = fileURLToPath(
  new URL("../../../typedoc-config/tsdoc.json", import.meta.url)
)

const roots: string[] = []

afterAll(() => {
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true }))
})

type RenderOptions = {
  files: Record<string, string>
  entryPoints?: string[]
  options?: Record<string, unknown>
  /** Change the converted project before it's rendered. */
  prepare?: (project: ProjectReflection) => void
}

export type RenderedProject = {
  project: ProjectReflection
  theme: MarkdownTheme
  router: MedusaRouter
  /** The content of the generated files by their path. */
  output: Record<string, string>
}

/** The formatting options that the references are generated with. */
export const REFERENCES_FORMATTING: FormattingOptionType = {
  showCommentsAsHeader: true,
  parameterStyle: "component",
  parameterComponent: "TypeList",
  sections: {
    member_signature_title: false,
    member_signature_returns: false,
    member_declaration_children: false,
    member_force_title: false,
  },
}

/**
 * Convert a temporary TypeScript project, then render it with the theme.
 * `{root}` in options is replaced with the project's path.
 */
export async function render({
  files,
  entryPoints = ["index.ts"],
  options = {},
  prepare,
}: RenderOptions): Promise<RenderedProject> {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "typedoc-theme-")))
  roots.push(root)

  const allFiles: Record<string, string> = {
    "tsdoc.json": JSON.stringify({ extends: [TSDOC_CONFIG_PATH] }),
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2021",
        lib: ["ES2021"],
        module: "ESNext",
        moduleResolution: "Bundler",
        types: [],
      },
      include: ["**/*.ts"],
    }),
    ...files,
  }
  Object.entries(allFiles).forEach(([file, content]) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  })

  const app = await Application.bootstrap({
    name: "references",
    entryPoints: entryPoints.map((entryPoint) => path.join(root, entryPoint)),
    tsconfig: path.join(root, "tsconfig.json"),
    basePath: root,
    logLevel: "Error",
    readme: "none",
    githubPages: false,
    disableGit: true,
    gitRevision: "develop",
    sourceLinkTemplate: "https://github.com/{path}#L{line}",
  })
  load(app)
  Object.entries({ theme: "markdown", router: "medusa", ...options }).forEach(
    ([name, value]) =>
      app.options.setValue(
        name as keyof TypeDocOptions,
        (typeof value === "string"
          ? value.replace("{root}", root)
          : value) as never
      )
  )

  const project = await app.convert()
  if (!project) {
    throw new Error("Typedoc failed to convert the project")
  }
  prepare?.(project)

  // Typedoc unsets the theme and router after rendering
  let theme: MarkdownTheme | undefined
  let router: MedusaRouter | undefined
  app.renderer.on(RendererEvent.BEGIN, () => {
    theme = app.renderer.theme as MarkdownTheme
    router = app.renderer.router as MedusaRouter
  })

  const out = path.join(root, "out")
  await app.renderer.render(project, out)
  if (app.logger.hasErrors() || !existsSync(out) || !theme || !router) {
    throw new Error("Typedoc failed to render the project")
  }

  const output = Object.fromEntries(
    readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = path.join(entry.parentPath, entry.name)
        return [
          path.relative(out, file).split(path.sep).join("/"),
          readFileSync(file, "utf-8"),
        ]
      })
  )

  return { project, theme, router, output }
}

export type RenderedPage = DocPage & { toc: NonNullable<DocPage["toc"]> }

export type RenderedReferences = RenderedProject & {
  getPage: (file: string) => RenderedPage
}

/** Render a project using the `json` theme and the references' options. */
export async function renderReferences({
  formatting,
  options,
  ...rest
}: RenderOptions & {
  formatting?: Record<string, FormattingOptionType>
}): Promise<RenderedReferences> {
  const rendered = await render({
    ...rest,
    options: {
      theme: "json",
      entryDocument: "_index.json",
      mdxOutput: true,
      hideInPageTOC: true,
      objectLiteralTypeDeclarationStyle: "component",
      formatting: { "*": REFERENCES_FORMATTING, ...formatting },
      ...options,
    },
  })

  return {
    ...rendered,
    getPage: (file) => {
      if (!(file in rendered.output)) {
        throw new Error(
          `${file} isn't in ${Object.keys(rendered.output).join(", ")}`
        )
      }
      return JSON.parse(rendered.output[file]) as RenderedPage
    },
  }
}

export function getBlocks<TKind extends DocBlock["kind"]>(
  page: DocPage,
  kind: TKind
): Extract<DocBlock, { kind: TKind }>[] {
  return page.blocks.filter(
    (block): block is Extract<DocBlock, { kind: TKind }> => block.kind === kind
  )
}

/** The blocks between a heading and the next one. */
export function getSection(page: RenderedPage, headingId: string): DocBlock[] {
  const start = page.blocks.findIndex(
    (block) => block.kind === "heading" && block.id === headingId
  )
  if (start === -1) {
    throw new Error(
      `${headingId} isn't in ${page.toc.map(({ id }) => id).join(", ")}`
    )
  }
  const rest = page.blocks.slice(start + 1)
  const end = rest.findIndex((block) => block.kind === "heading")

  return end === -1 ? rest : rest.slice(0, end)
}
