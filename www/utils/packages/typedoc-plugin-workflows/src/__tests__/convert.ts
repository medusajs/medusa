import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import {
  Application,
  Comment,
  DeclarationReflection,
  DocumentReflection,
  ProjectReflection,
} from "typedoc"
import { load as loadCustomPlugin } from "typedoc-plugin-custom"
import type { MedusaEvent } from "types"
import { fileURLToPath } from "url"
import { findReflectionInNamespaces } from "utils"
import { afterAll, vi } from "vitest"
import { load } from "../index.js"
import WorkflowsPlugin from "../plugin.js"
import { registerWorkflows } from "./workflow-manager.js"

const TSDOC_CONFIG_PATH = fileURLToPath(
  new URL("../../../typedoc-config/tsdoc.json", import.meta.url)
)

const SDK = `
export interface StepFunction<TInput, TOutput> {
  (input?: TInput): TOutput & {
    config(config: { name?: string; async?: boolean }): TOutput
  }
  __step__: string
}
export interface ExportedWorkflow<TInput, TOutput> {
  run(input: TInput): TOutput
}
export type Hook<TName extends string, TInput> = { name: TName; input: TInput }
type ConvertHook<THook> = THook extends Hook<infer TName, infer TInput>
  ? { [K in TName]: (invoke: (input: TInput) => void) => void }
  : never
type ConvertHooks<THooks extends any[]> = THooks extends [infer A, ...infer R]
  ? ConvertHook<A> & ConvertHooks<R>
  : {}
export type ReturnWorkflow<TInput, TOutput, THooks extends any[]> = {
  (container?: unknown): { id: string } & ExportedWorkflow<TInput, TOutput>
} & {
  runAsStep(args: { input: TInput }): TOutput & {
    config(config: { name?: string }): TOutput
  }
  hooks: ConvertHooks<THooks>
}
export type WorkflowData<T = unknown> = T & { __type: string }
export type Container = { resolve(name: string): any }
export declare const Modules: {
  ORDER: "order"
  API_KEY: "api_key"
  CART: "cart"
}
export declare class WorkflowResponse<TOutput, const THooks extends any[] = []> {
  constructor(output: TOutput, options?: { hooks: THooks })
  output: TOutput
  hooks: THooks
}
export declare function createStep<TInput, TOutput>(
  name: string | { name: string; async?: boolean },
  invoke: (input: TInput, context: { container: Container }) => TOutput,
  compensate?: (input: any, context: { container: Container }) => void
): StepFunction<TInput, TOutput>
export declare function createWorkflow<
  TInput, TOutput, THooks extends any[] = []
>(
  name: string | { name: string },
  composer: (input: TInput) => WorkflowResponse<TOutput, THooks> | void
): ReturnWorkflow<TInput, TOutput, THooks>
export declare function createHook<TName extends string, TInput>(
  name: TName, input: TInput
): Hook<TName, TInput>
export declare function parallelize(...steps: unknown[]): any[]
export declare function transform<T, U>(input: T, fn: (input: T) => U): U
export declare function when(
  ...args: unknown[]
): { then<T>(resolver: () => T): T | undefined }
`

const SDK_IMPORT = `import {
  Container, Modules, WorkflowResponse, createHook, createStep, createWorkflow,
  parallelize, transform, when, Hook, ReturnWorkflow, StepFunction, WorkflowData,
} from "SDK_PATH"
`

const roots: string[] = []

afterAll(() => {
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true }))
})

type ConvertOptions = {
  steps?: string
  workflows: string
  /** The IDs of the steps that each workflow runs, by the workflow's ID. */
  registered: Record<string, string[]>
  events?: Partial<MedusaEvent>[]
  enabled?: boolean
  workflowsPath?: string
}

export type ConvertedWorkflows = {
  project: ProjectReflection
  get: (name: string) => DeclarationReflection
}

/**
 * Convert temporary steps and workflows with the plugins that the references
 * are generated with. They're exported from the `Steps` and `Workflows` namespaces.
 */
export async function convert({
  steps = "export {}",
  workflows,
  registered,
  events = [],
  enabled = true,
  workflowsPath = "workflows.ts",
}: ConvertOptions): Promise<ConvertedWorkflows> {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), "typedoc-workflows-"))
  )
  roots.push(root)
  registerWorkflows(registered)
  vi.spyOn(WorkflowsPlugin.prototype, "readEventsJson").mockImplementation(
    function (this: WorkflowsPlugin) {
      this["events"] = events as MedusaEvent[]
    }
  )

  const relativePath = (from: string, to: string) =>
    `./${path.posix.relative(path.posix.dirname(from), to)}`
  const stepNames = [...steps.matchAll(/^export const (\w+)/gm)].map(
    ([, name]) => name
  )
  const files: Record<string, string> = {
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
    "sdk.ts": SDK,
    "steps.ts": `${SDK_IMPORT.replace("SDK_PATH", "./sdk")}${steps}`,
    [workflowsPath]: `${SDK_IMPORT.replace(
      "SDK_PATH",
      relativePath(workflowsPath, "sdk")
    )}import { ${stepNames.join(", ")} } from "${relativePath(workflowsPath, "steps")}"
${workflows}`,
    "index.ts": `export * as Steps from "./steps"
export * as Workflows from "./${workflowsPath.replace(/\.ts$/, "")}"
`,
  }
  Object.entries(files).forEach(([file, content]) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), content)
  })

  const app = await Application.bootstrap({
    entryPoints: [path.join(root, "index.ts")],
    tsconfig: path.join(root, "tsconfig.json"),
    logLevel: "Error",
    readme: "none",
    disableGit: true,
    sourceLinkTemplate: "https://github.com/{path}#L{line}",
    skipErrorChecking: true,
  })
  // It converts workflows and steps to functions
  loadCustomPlugin(app)
  load(app)
  app.options.setValue("enableWorkflowsPlugins" as never, enabled as never)

  const project = await app.convert()
  if (!project) {
    throw new Error("Typedoc failed to convert the project")
  }

  return {
    project,
    get: (name) => {
      const reflection = findReflectionInNamespaces(project, name)
      if (!(reflection instanceof DeclarationReflection)) {
        throw new Error(`Couldn't find the reflection of ${name}`)
      }

      return reflection
    },
  }
}

export function getTags(
  comment: Comment | undefined,
  tag: `@${string}`
): string[] {
  return (comment?.getTags(tag) || []).map(({ content }) =>
    content.map(({ text }) => text).join("")
  )
}

/** The latest `@tags` value has all the tags of a reflection. */
export function getLatestTags(comment: Comment | undefined): string[] {
  return (getTags(comment, "@tags").pop() || "").split(",").sort()
}

export type StepTree = [string, ...(string | StepTree)[]]

/**
 * The documents of a workflow as `[depth, modifier, name]`, followed by the
 * documents nested in it.
 */
export function getStepTree(
  documents: DocumentReflection[] | undefined
): StepTree[] {
  return (documents || []).map((document) => [
    [
      getTags(document.comment, "@workflowDepth")[0],
      ...(document.comment?.modifierTags || []),
      document.name,
    ].join(" "),
    ...getStepTree(document.children),
  ])
}
