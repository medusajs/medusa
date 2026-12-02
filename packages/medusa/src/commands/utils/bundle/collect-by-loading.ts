import {
  dynamicImport,
  getDefinedFileConfig,
  HOOK_REGISTRATIONS_KEY,
  isExcludedResourceFile,
  readDirRecursive,
} from "@medusajs/framework/utils"
import path, { join, parse } from "path"
import { isPlainData } from "./plain-data"
import type { DiscoveredResources } from "./verify-manifest"
import { buildWorkflowManifest } from "./workflow-manifest"

const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
  "HEAD",
]

const isSourceFile = (name: string) =>
  /\.(js|ts)$/.test(name) && !name.endsWith(".d.ts")

async function listFiles(dir: string) {
  const entries = await readDirRecursive(dir, { ignoreMissing: true })
  return entries
    .filter(
      (entry) =>
        !entry.isDirectory() &&
        isSourceFile(entry.name) &&
        // Same exclusions as the runtime's resource discovery
        !isExcludedResourceFile(entry.name)
    )
    .map((entry) => join(entry.path, entry.name))
    .filter((file) => !file.includes("__tests__"))
}

/**
 * Describes the resources by loading every route, middleware, subscriber and
 * workflow file and reading what they export and register: how the manifest
 * was collected before files were read instead of loaded. Only used to verify
 * what reading finds (`MEDUSA_BUNDLE_VERIFY_MANIFEST`).
 *
 * A file that throws when it loads is listed in `errors`, not fatal.
 */
export async function collectByLoading({
  imported,
  apiDirs,
  subscriberDirs,
  workflowDirs,
  workflowFiles,
  scheduledWorkflows,
}: {
  /** Filled by the module loader with every file imported and its exports */
  imported: Map<string, Record<string, any>>
  apiDirs: string[]
  subscriberDirs: string[]
  workflowDirs: string[]
  /** Workflow id -> file, as recorded by the patched `WorkflowManager.register` */
  workflowFiles: Map<string, string>
  scheduledWorkflows: Set<string>
}): Promise<{ discovered: DiscoveredResources; errors: string[] }> {
  const errors: string[] = []
  const load = async (file: string) => {
    try {
      await dynamicImport(file)
    } catch (error) {
      const message = String((error as Error)?.message ?? error)
      errors.push(`${file}: ${message.split("\n")[0]}`)
    }
  }

  for (const dir of apiDirs) {
    for (const file of await listFiles(dir)) {
      const { name } = parse(file)
      const segments = file.slice(dir.length).split(path.sep)
      const isRoute =
        name === "route" && !segments.some((segment) => segment.startsWith("_"))
      const isMiddlewares = name === "middlewares" && path.dirname(file) === dir
      if (isRoute || isMiddlewares) {
        await load(file)
      }
    }
  }
  for (const dir of [...subscriberDirs, ...workflowDirs]) {
    for (const file of await listFiles(dir)) {
      if (!dir.endsWith("workflows") && parse(file).name === "index") {
        continue
      }
      await load(file)
    }
  }

  const routes: NonNullable<DiscoveredResources["routes"]> = {}
  const subscribers: NonNullable<DiscoveredResources["subscribers"]> = {}

  for (const [file, fileExports] of imported) {
    if (getDefinedFileConfig(file)) {
      continue
    }
    const { name } = parse(file)

    if (name === "route") {
      routes[file] = {
        methods: Object.keys(fileExports).filter(
          (key) =>
            HTTP_METHODS.includes(key) && typeof fileExports[key] === "function"
        ),
        ...("AUTHENTICATE" in fileExports && {
          authenticate: !!fileExports.AUTHENTICATE,
        }),
        ...("CORS" in fileExports && { cors: !!fileExports.CORS }),
      }
    } else if (
      name !== "middlewares" &&
      file.includes(`${path.sep}subscribers${path.sep}`) &&
      typeof fileExports.default === "function" &&
      fileExports.config &&
      isPlainData(fileExports.config)
    ) {
      subscribers[file] = {
        config: fileExports.config,
        handlerName: fileExports.default.name,
      }
    }
  }

  const workflowManifest = buildWorkflowManifest({
    workflowFiles,
    scheduledWorkflows,
    hookRegistrations: (global as any)[HOOK_REGISTRATIONS_KEY],
    workflowDirs,
    hasFileConfig: (file) => !!getDefinedFileConfig(file),
  })

  return {
    discovered: {
      routes,
      subscribers,
      workflows: workflowManifest.workflows,
      workflowHooks: workflowManifest.workflowHooks,
      lazyWorkflowFiles: workflowManifest.lazyWorkflowFiles,
    },
    errors,
  }
}
