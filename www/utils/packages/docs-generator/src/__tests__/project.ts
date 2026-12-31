import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import ts from "typescript"
import { stringify } from "yaml"
import { afterEach, vi } from "vitest"
import GeneratorEventManager from "../classes/helpers/generator-event-manager.js"

export type Project = {
  root: string
  resolve: (filePath: string) => string
  write: (filePath: string, content: string) => string
  read: (filePath: string) => string
  exists: (filePath: string) => boolean
}

const roots: string[] = []

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true }))
})

/**
 * Create a temporary monorepo that the generators read from and write to. It's
 * removed after each test.
 */
export function createProject(files: Record<string, string> = {}): Project {
  const root = mkdtempSync(path.join(tmpdir(), "docs-generator-"))
  roots.push(root)
  vi.stubEnv("MONOREPO_ROOT_PATH", root)

  const resolve = (filePath: string) => path.join(root, filePath)
  const project: Project = {
    root,
    resolve,
    write: (filePath, content) => {
      mkdirSync(path.dirname(resolve(filePath)), { recursive: true })
      writeFileSync(resolve(filePath), content)
      return resolve(filePath)
    },
    read: (filePath) => readFileSync(resolve(filePath), "utf-8"),
    exists: (filePath) => existsSync(resolve(filePath)),
  }

  const defaultFiles: Record<string, string> = {
    "_tsconfig.base.json": JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2021",
        module: "Node16",
        moduleResolution: "Node16",
        types: [],
      },
      files: [],
    }),
    "www/utils/generated/events-output.json": "[]",
    "www/utils/generated/route-examples-output/route-examples.json": "{}",
    "www/utils/generated/oas-output/base/admin.oas.base.yaml": stringify({
      openapi: "3.0.0",
      tags: [],
    }),
    "www/utils/generated/oas-output/base/store.oas.base.yaml": stringify({
      openapi: "3.0.0",
      tags: [],
    }),
  }

  Object.entries({ ...defaultFiles, ...files }).forEach(([file, content]) =>
    project.write(file, content)
  )

  return project
}

export type ParsedSource = {
  sourceFile: ts.SourceFile
  checker: ts.TypeChecker
  generatorEventManager: GeneratorEventManager
}

/**
 * Parse a TypeScript snippet with type information.
 */
export function parseSource(
  content: string,
  fileName = "/src/file.ts"
): ParsedSource {
  const options: ts.CompilerOptions = {
    strict: true,
    target: ts.ScriptTarget.ES2021,
    types: [],
  }
  const host = ts.createCompilerHost(options, true)
  const { getSourceFile, fileExists, readFile } = host
  host.getSourceFile = (name, ...args) =>
    name === fileName
      ? ts.createSourceFile(name, content, ts.ScriptTarget.ES2021, true)
      : getSourceFile.call(host, name, ...args)
  host.fileExists = (name) => name === fileName || fileExists.call(host, name)
  host.readFile = (name) =>
    name === fileName ? content : readFile.call(host, name)

  const program = ts.createProgram([fileName], options, host)

  return {
    sourceFile: program.getSourceFile(fileName)!,
    checker: program.getTypeChecker(),
    generatorEventManager: new GeneratorEventManager(),
  }
}

/**
 * Find the first node matching a condition.
 */
export function findNode<T extends ts.Node>(
  root: ts.Node,
  condition: (node: ts.Node) => node is T
): T {
  const find = (node: ts.Node): T | undefined =>
    condition(node) ? node : ts.forEachChild(node, find)
  const found = find(root)

  if (!found) {
    throw new Error("Couldn't find the node")
  }

  return found
}

/**
 * Find the class member, interface member, variable, function, or type that has
 * the specified name.
 */
export function findNamed(root: ts.Node, name: string): ts.NamedDeclaration {
  return findNode(
    root,
    (node): node is ts.NamedDeclaration =>
      "name" in node &&
      node.name !== undefined &&
      ts.isIdentifier(node.name as ts.Node) &&
      (node.name as ts.Identifier).text === name
  )
}
