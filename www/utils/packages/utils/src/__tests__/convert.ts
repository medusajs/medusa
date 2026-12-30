import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import {
  Application,
  DeclarationReflection,
  ProjectReflection,
  ReflectionType,
  SignatureReflection,
  SomeType,
} from "typedoc"
import { afterAll } from "vitest"

const roots: string[] = []

afterAll(() => {
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true }))
})

export type ConvertedProject = {
  project: ProjectReflection
  get: (name: string) => DeclarationReflection
  getType: (name: string) => SomeType
  getSignature: (name: string) => SignatureReflection
}

/**
 * Convert temporary TypeScript files. Each file is a module if there are
 * multiple files.
 */
export async function convert(
  files: string | Record<string, string>
): Promise<ConvertedProject> {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "typedoc-utils-")))
  roots.push(root)

  const sources = typeof files === "string" ? { "index.ts": files } : files
  Object.entries({
    ...sources,
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2021",
        lib: ["ES2021"],
        module: "ESNext",
        moduleResolution: "Bundler",
        types: [],
      },
      include: ["*.ts"],
    }),
  }).forEach(([file, content]) => writeFileSync(path.join(root, file), content))

  const app = await Application.bootstrap({
    entryPoints: Object.keys(sources).map((file) => path.join(root, file)),
    tsconfig: path.join(root, "tsconfig.json"),
    logLevel: "Error",
    readme: "none",
    disableGit: true,
    sourceLinkTemplate: "https://github.com/{path}#L{line}",
  })
  const project = await app.convert()
  if (!project) {
    throw new Error("Typedoc failed to convert the project")
  }

  const get = (name: string) => {
    const reflection = project.getChildByName(name)
    if (!(reflection instanceof DeclarationReflection)) {
      throw new Error(`Couldn't find the reflection of ${name}`)
    }

    return reflection
  }

  return {
    project,
    get,
    getType: (name) => {
      const reflection = get(name)

      // Aliases of object types hold the members themselves
      return reflection.type || new ReflectionType(reflection)
    },
    getSignature: (name) => {
      const signature = get(name).signatures?.[0]
      if (!signature) {
        throw new Error(`${name} doesn't have a signature`)
      }

      return signature
    },
  }
}
