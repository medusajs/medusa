import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { Application, ProjectReflection, TypeDocOptions } from "typedoc"
import { fileURLToPath } from "url"
import { afterAll } from "vitest"

const TSDOC_CONFIG_PATH = fileURLToPath(
  new URL("../../../typedoc-config/tsdoc.json", import.meta.url)
)

const roots: string[] = []

afterAll(() => {
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true }))
})

type ConvertOptions = {
  files: Record<string, string>
  load: (app: Application) => void
  options?: Record<string, unknown>
  entryPoints?: string[]
}

export type ConvertedProject = {
  app: Application
  project: ProjectReflection
  root: string
}

/**
 * Convert a temporary TypeScript project using only the loaded plugins.
 * `{root}` in options is replaced with the project's path.
 */
export async function convert({
  files,
  load,
  options = {},
  entryPoints = ["index.ts"],
}: ConvertOptions): Promise<ConvertedProject> {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "typedoc-plugin-")))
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
        experimentalDecorators: true,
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
    entryPoints: entryPoints.map((entryPoint) => path.join(root, entryPoint)),
    tsconfig: path.join(root, "tsconfig.json"),
    logLevel: "Error",
    readme: "none",
  })
  load(app)
  Object.entries(options).forEach(([name, value]) =>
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

  return { app, project, root }
}
