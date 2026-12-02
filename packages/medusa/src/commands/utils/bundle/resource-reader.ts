import { readdirSync } from "fs"
import path from "path"
import type * as TypeScript from "typescript"
import {
  Described,
  Lookup,
  MISSING,
  Resolved,
  SourceReader,
  TS,
} from "./source-reader"

export { loadTypeScript } from "./source-reader"

const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
  "HEAD",
]

/** Folders the workflow scan never enters */
const WORKFLOW_SCAN_SKIPPED_DIRS = new Set([
  "node_modules",
  "__tests__",
  "__fixtures__",
  "__mocks__",
  "integration-tests",
  "admin",
  "scripts",
  "migration-scripts",
])

/** Same exclusions as the runtime's resource discovery */
const EXCLUDED_RESOURCE_FILES = [
  /^_[^/\\]*(\.[^/\\]+)?$/,
  /\.spec\.[jt]s$/,
  /\.test\.[jt]s$/,
]

export type ReadResources = {
  routes: Record<
    string,
    { methods: string[]; authenticate?: boolean; cors?: boolean }
  >
  subscribers: Record<
    string,
    { config: Record<string, unknown>; handlerName: string }
  >
  /** Workflow id -> the file defining it */
  workflowFiles: Map<string, string>
  scheduledWorkflows: Set<string>
  hookRegistrations: { workflowId: string; file: string }[]
  /** Files with a `defineFileConfig` call */
  fileConfigured: Set<string>
  /** Files the reader could not describe, with why: they load at boot */
  unreadable: Record<string, string>
}

type ReadOptions = {
  ts: TS
  apiDirs: string[]
  subscriberDirs: string[]
  /** Folders scanned for createWorkflow calls and hook registrations */
  workflowScanDirs: string[]
}

function listFiles(
  dir: string,
  skippedDirs: Set<string>,
  isResource: (name: string) => boolean,
  out: string[] = []
) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!skippedDirs.has(entry.name)) {
        listFiles(full, skippedDirs, isResource, out)
      }
    } else if (isResource(entry.name)) {
      out.push(full)
    }
  }
  return out
}

const isCompiledFile = (name: string) =>
  name.endsWith(".js") && !name.endsWith(".d.ts")

/**
 * Describes an application's routes, subscribers, workflows and workflow
 * hooks by parsing their compiled files, without loading any of them (so
 * code that fails or has side effects when a file loads doesn't matter).
 *
 * Anything that can't be told from the source is listed in `unreadable` with
 * the reason, and is not described: those files load at boot.
 */
export function readResources({
  ts,
  apiDirs,
  subscriberDirs,
  workflowScanDirs,
}: ReadOptions): ReadResources {
  const reader = new SourceReader(ts)
  const result: ReadResources = {
    routes: {},
    subscribers: {},
    workflowFiles: new Map(),
    scheduledWorkflows: new Set(),
    hookRegistrations: [],
    fileConfigured: new Set(),
    unreadable: {},
  }
  const markUnreadable = (file: string, reason: string) => {
    result.unreadable[file] ??= reason
  }

  // Files creating workflows whose ids are only known at run time
  const factoryFiles = new Set<string>()

  scanWorkflows()

  const importsFactory = createFactoryCheck()

  for (const dir of apiDirs) {
    const files = listFiles(
      dir,
      new Set(["__tests__"]),
      (name) =>
        name === "route.js" &&
        !EXCLUDED_RESOURCE_FILES.some((exclude) => exclude.test(name))
    )
    for (const file of files) {
      const segments = file.slice(dir.length).split(path.sep)
      if (!segments.some((segment) => segment.startsWith("_"))) {
        readRoute(file)
      }
    }
  }

  for (const dir of subscriberDirs) {
    const files = listFiles(
      dir,
      new Set(["__tests__"]),
      (name) =>
        isCompiledFile(name) &&
        !EXCLUDED_RESOURCE_FILES.some((exclude) => exclude.test(name))
    )
    for (const file of files) {
      if (path.parse(file).name !== "index") {
        readSubscriber(file)
      }
    }
  }

  // A file that can't be described loads at boot: what it registers isn't
  // deferred or attributed to it
  result.hookRegistrations = result.hookRegistrations.filter(
    ({ file }) => !(file in result.unreadable)
  )

  return result

  // ---------------------------------------------------------------- workflows

  function scanWorkflows() {
    // Exported (or local) name -> the ids of the workflows assigned to it
    const workflowsByName = new Map<string, Set<string>>()
    const hookCalls: {
      file: string
      info: Described
      target: TypeScript.Node
    }[] = []
    const scanned = new Set<string>()

    for (const dir of workflowScanDirs) {
      const files = listFiles(
        dir,
        WORKFLOW_SCAN_SKIPPED_DIRS,
        (name) => isCompiledFile(name) && !/\.(spec|test)\.js$/.test(name)
      )
      for (const file of files) {
        if (scanned.has(file)) {
          continue
        }
        scanned.add(file)

        const text = reader.readText(file)
        if (text === undefined) {
          continue
        }
        const definesWorkflow = text.includes("createWorkflow")
        const registersHook = text.includes(".hooks.")
        if (!definesWorkflow && !registersHook) {
          continue
        }
        if (text.includes("defineFileConfig")) {
          result.fileConfigured.add(file)
        }

        const info = reader.describe(file, text)
        if (info.failed) {
          markUnreadable(file, `workflow: ${info.failed}`)
          if (definesWorkflow) {
            factoryFiles.add(file)
          }
          continue
        }

        for (const call of reader.callsOf(info)) {
          if (
            definesWorkflow &&
            reader.calleeName(call) === "createWorkflow" &&
            call.arguments.length >= 2
          ) {
            const definition = readWorkflowDefinition(call, info)
            if (!definition) {
              markUnreadable(
                file,
                "workflow: can't read the id of a createWorkflow call"
              )
              factoryFiles.add(file)
              continue
            }
            if (!result.workflowFiles.has(definition.id)) {
              result.workflowFiles.set(definition.id, file)
            }
            if (definition.scheduled) {
              result.scheduledWorkflows.add(definition.id)
            }
            for (const name of assignedNames(call)) {
              const ids = workflowsByName.get(name) ?? new Set<string>()
              ids.add(definition.id)
              workflowsByName.set(name, ids)
            }
          }

          if (registersHook) {
            const callee = reader.unwrap(call.expression)
            const hooks =
              callee && ts.isPropertyAccessExpression(callee)
                ? reader.unwrap(callee.expression)
                : undefined
            if (
              hooks &&
              ts.isPropertyAccessExpression(hooks) &&
              hooks.name.text === "hooks"
            ) {
              hookCalls.push({ file, info, target: hooks.expression })
            }
          }
        }
      }
    }

    // Hooks are tied to workflows once every workflow is known
    const registered = new Set<string>()
    for (const { file, info, target } of hookCalls) {
      const name = reader.workflowNameOf(target, info)
      const ids = name ? workflowsByName.get(name) : undefined
      if (!ids || ids.size !== 1) {
        markUnreadable(
          file,
          ids && ids.size > 1
            ? `hook: more than one workflow is named '${name}'`
            : `hook: can't tell which workflow '${name}' is`
        )
        continue
      }
      const [workflowId] = ids
      if (!registered.has(`${workflowId}\0${file}`)) {
        registered.add(`${workflowId}\0${file}`)
        result.hookRegistrations.push({ workflowId, file })
      }
    }
  }

  /** The workflow's id, and whether it is scheduled */
  function readWorkflowDefinition(
    call: TypeScript.CallExpression,
    info: Described
  ): { id: string; scheduled: boolean } | undefined {
    const first = reader.resolve(call.arguments[0], info)
    let id: unknown
    let scheduled = false
    if (first && "node" in first && ts.isObjectLiteralExpression(first.node)) {
      const name = reader.objectProperty(first.node, "name")
      const literal = reader.literal(reader.resolve(name, first.info))
      id = literal.known ? literal.value : undefined
      scheduled = first.node.properties.some(
        (prop) => reader.propertyName(prop) === "schedule"
      )
    } else {
      const literal = reader.literal(first)
      id = literal.known ? literal.value : undefined
    }
    return typeof id === "string" && id ? { id, scheduled } : undefined
  }

  /**
   * The names a createWorkflow call is assigned to:
   * `exports.X = createWorkflow(...)` and `const X = createWorkflow(...)`.
   */
  function assignedNames(call: TypeScript.CallExpression) {
    const names: string[] = []
    let current: TypeScript.Node = call
    let parent = current.parent
    for (;;) {
      while (parent && ts.isParenthesizedExpression(parent)) {
        current = parent
        parent = parent.parent
      }
      if (
        parent &&
        ts.isBinaryExpression(parent) &&
        parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        parent.right === current
      ) {
        const left = parent.left
        if (ts.isPropertyAccessExpression(left)) {
          const object = reader.unwrap(left.expression)
          if (
            object &&
            ((ts.isIdentifier(object) && object.text === "exports") ||
              (ts.isPropertyAccessExpression(object) &&
                object.name.text === "exports"))
          ) {
            names.push(left.name.text)
          }
        }
        current = parent
        parent = parent.parent
        continue
      }
      break
    }
    if (
      parent &&
      ts.isVariableDeclaration(parent) &&
      ts.isIdentifier(parent.name)
    ) {
      names.push(parent.name.text)
    }
    return names
  }

  // ---------------------------------------------------------------- imports

  /**
   * Whether a file imports (directly or through other relative imports) a
   * file creating workflows with ids only known at run time. Deferring it
   * could hide one of those workflows.
   */
  function createFactoryCheck() {
    const imports = new Map<string, string[]>()
    // Files that can't reach a factory file
    const clean = new Set<string>()

    const importsOf = (file: string) => {
      let found = imports.get(file)
      if (!found) {
        found = []
        const text = reader.readText(file) ?? ""
        for (const match of text.matchAll(
          /require\(\s*["'](\.[^"']*)["']\s*\)/g
        )) {
          const resolved = reader.resolveSpec(match[1], file)
          if (resolved) {
            found.push(resolved)
          }
        }
        imports.set(file, found)
      }
      return found
    }

    return (start: string) => {
      if (!factoryFiles.size) {
        return false
      }
      const seen = new Set([start])
      const queue = [start]
      while (queue.length) {
        const file = queue.pop()!
        for (const imported of importsOf(file)) {
          if (factoryFiles.has(imported)) {
            return true
          }
          if (!seen.has(imported) && !clean.has(imported)) {
            seen.add(imported)
            queue.push(imported)
          }
        }
      }
      seen.forEach((file) => clean.add(file))
      return false
    }
  }

  // ---------------------------------------------------------------- routes

  /** Reads a file to describe it, or marks it unreadable and returns nothing */
  function open(file: string, kind: string): Described | undefined {
    const text = reader.readText(file)
    if (text === undefined) {
      markUnreadable(file, `${kind}: can't be read`)
      return undefined
    }
    if (text.includes("defineFileConfig")) {
      // Decided at run time: loads at boot, as without a manifest
      result.fileConfigured.add(file)
      return undefined
    }
    const info = reader.describe(file, text)
    if (info.failed) {
      markUnreadable(file, `${kind}: ${info.failed}`)
      return undefined
    }
    if (importsFactory(file)) {
      markUnreadable(
        file,
        `${kind}: imports a file that creates workflows with ids only known at run time`
      )
      return undefined
    }
    return info
  }

  function readRoute(file: string) {
    const info = open(file, "route")
    if (!info) {
      return
    }

    const lookup = (name: string): Lookup => reader.lookupExport(file, name)
    const entry: ReadResources["routes"][string] = { methods: [] }

    // Exports in the order the file declares them, then the ones it only
    // re-exports from other files
    const names = [
      ...[...info.exported.keys()].filter((key) => HTTP_METHODS.includes(key)),
      ...HTTP_METHODS.filter((method) => !info.exported.has(method)),
    ]
    for (const name of names) {
      const found = lookup(name)
      if (found === MISSING) {
        continue
      }
      const kind = reader.kindOf(found)
      if (kind === "function") {
        entry.methods.push(name)
      } else if (kind === "unknown") {
        return markUnreadable(file, `route: can't tell what ${name} is`)
      }
    }

    for (const [flag, key] of [
      ["AUTHENTICATE", "authenticate"],
      ["CORS", "cors"],
    ] as const) {
      const found = lookup(flag)
      if (found === MISSING) {
        continue
      }
      const value = reader.literal(found as Resolved | undefined)
      if (!value.known) {
        return markUnreadable(file, `route: can't read ${flag}`)
      }
      entry[key] = !!value.value
    }

    result.routes[file] = entry
  }

  // ---------------------------------------------------------------- subscribers

  function readSubscriber(file: string) {
    const info = open(file, "subscriber")
    if (!info) {
      return
    }

    const handler = reader.lookupExport(file, "default")
    const config = reader.lookupExport(file, "config")
    // Without both, the file is not a subscriber the loader registers
    if (handler === MISSING || config === MISSING) {
      return
    }

    const kind = reader.kindOf(handler)
    if (kind === "other") {
      return
    }
    if (kind === "unknown") {
      return markUnreadable(
        file,
        "subscriber: can't tell what the default export is"
      )
    }

    const value = reader.literal(config)
    if (!value.known) {
      return markUnreadable(
        file,
        "subscriber: config isn't written out (e.g. an event constant from a package)"
      )
    }
    if (!value.value) {
      return
    }
    if (typeof value.value !== "object" || Array.isArray(value.value)) {
      return markUnreadable(file, "subscriber: config isn't an object")
    }

    const handlerName =
      handler && "node" in handler
        ? reader.functionName(handler.node)
        : undefined
    if (!handlerName) {
      return markUnreadable(
        file,
        "subscriber: can't tell the name of the default export"
      )
    }

    result.subscribers[file] = {
      config: value.value as Record<string, unknown>,
      handlerName,
    }
  }
}
