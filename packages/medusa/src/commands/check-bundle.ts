import { MedusaAppLoader } from "@medusajs/framework"
import { WorkflowScheduler } from "@medusajs/framework/orchestration"
import {
  checkDeferredLoads,
  ContainerRegistrationKeys,
  formatDeferredLoadCheck,
  getBuildManifest,
  getResolvedPlugins,
  mergePluginModules,
  setDeferredLoadLogger,
} from "@medusajs/framework/utils"
import { closeSync, openSync, readFileSync, writeSync } from "fs"
import path from "path"
import { initializeContainer } from "../loaders"

/**
 * `medusa-bundle.js check`: loads everything the bundle's build manifest
 * deferred to first use, once, and reports what can't be loaded. Needs no
 * database or network. Runs inside the bundle, so it loads through the same
 * hooks and tables as the running app.
 *
 * Not covered: lazy requires inside functions, files read from disk at run
 * time, and the modules' loaders (a module's code is loaded schema-only,
 * as for type generation, without running them).
 */
export default async function checkBundle({
  directory,
}: {
  directory: string
}) {
  const manifest = getBuildManifest()
  if (!manifest) {
    console.error("This is not a bundled build: there is nothing to check.")
    process.exit(1)
  }

  // Failures are collected and printed once below
  setDeferredLoadLogger({ error: () => {} })

  // Loading a scheduled workflow's file registers its schedule: nothing is
  // scheduled here
  WorkflowScheduler.setStorage({
    schedule: async () => {},
    remove: async () => {},
    removeAll: async () => {},
  } as any)

  const check = await checkDeferredLoads(manifest)

  // Lazy modules: the same schema-only load the build's collection pass does
  const lazyModules = Object.keys(manifest.lazyModules ?? {})
  if (lazyModules.length) {
    check.total += lazyModules.length
    try {
      const container = await initializeContainer(directory, {
        skipDbConnection: true,
        throwOnValidationError: false,
      })
      const configModule = container.resolve(
        ContainerRegistrationKeys.CONFIG_MODULE
      )
      mergePluginModules(
        configModule,
        await getResolvedPlugins(directory, configModule, true),
        directory
      )
      const { modules } = await new MedusaAppLoader().load({
        registerInContainer: false,
        schemaOnly: true,
      })
      for (const key of lazyModules.filter((key) => !modules?.[key])) {
        check.failures.push({
          kind: "module",
          target: key,
          reason: "it is not part of the configuration the bundle runs with",
        })
      }
    } catch (error) {
      check.failures.push({
        kind: "module",
        target: lazyModules.join(", "),
        reason: `${(error as Error).message}. The code of the lazy modules does not load.`,
      })
    }
  }

  // The packages copied next to the bundle, which it loads from there at run
  // time: whatever a deployment kept of node_modules
  const packagesFile = path.join(
    path.dirname(globalThis.__MEDUSA_BUNDLE_LAUNCHER__),
    "medusa-bundle.packages.json"
  )
  const packages: string[] = JSON.parse(readFileSync(packagesFile, "utf8"))
  for (const key of packages) {
    check.total++
    if (!onDisk(globalThis.__medusaKeyToPath(key))) {
      check.failures.push({
        kind: "package",
        target: key.slice("nm:".length),
        reason: "it is not in the bundle's node_modules",
      })
    }
  }

  const output = formatDeferredLoadCheck(check)
  // Synchronous: a piped stdout would lose its tail to process.exit
  writeSync(check.failures.length ? 2 : 1, output + "\n")
  process.exit(check.failures.length ? 1 : 0)
}

declare global {
  // Set by the bundle's launcher and entry
  var __MEDUSA_BUNDLE_LAUNCHER__: string
  var __medusaKeyToPath: (key: string) => string
}

/**
 * Whether a file is really on disk. `existsSync` can't tell: the bundle's
 * virtual fs answers for the folders of the packages it contains, whether or
 * not they were deployed. It doesn't patch `openSync`.
 */
function onDisk(file: string) {
  try {
    closeSync(openSync(file, "r"))
    return true
  } catch {
    return false
  }
}
