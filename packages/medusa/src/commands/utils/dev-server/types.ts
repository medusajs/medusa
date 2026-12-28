import { ApiLoader } from "@medusajs/framework"
import { Logger } from "@medusajs/framework/types"
import path from "path"

/**
 * Action types that can be performed on files
 */
export type FileChangeAction = "add" | "change" | "unlink"

/**
 * Configuration for path matching and exclusions
 */
export const CONFIG = {
  EXCLUDED_PATH_PATTERNS: ["node_modules"],
} as const

/**
 * The kinds of files the dev server reloads
 */
export type ResourceType =
  "route" | "workflow" | "subscriber" | "job" | "module"

const RESOURCE_DIRECTORIES = new Map<string, ResourceType>([
  ["api", "route"],
  ["workflows", "workflow"],
  ["subscribers", "subscriber"],
  ["jobs", "job"],
  ["modules", "module"],
])

/**
 * The kind of file `filePath` is, from the folder of the project's `src`
 * folder it is in (`src/api/...` is a route file, `src/workflows/...` a
 * workflow file, and so on), or undefined for any other file.
 */
export function getResourceType(
  filePath: string,
  rootDirectory: string
): ResourceType | undefined {
  const [sourceDirectory, directory] = path
    .relative(rootDirectory, filePath)
    .split(path.sep)

  return sourceDirectory === "src"
    ? RESOURCE_DIRECTORIES.get(directory)
    : undefined
}

/**
 * Global dependencies available in the dev server environment
 */
export interface DevServerGlobals {
  __MEDUSA_HMR_API_LOADER__?: ApiLoader
}

/**
 * Registers and unregisters workflows on the workflow engine module while the
 * dev server reloads files.
 */
export interface DevWorkflowRegistry {
  unregister(id: string): Promise<void>
  /**
   * Registers the workflows a reloaded file exports.
   */
  register(fileExports: Record<string, unknown>): Promise<void>
}

/**
 * Parameters for resource reload operations
 */
export interface ReloadParams {
  /**
   * The source of the log, used to prefix the log messages
   */
  logSource: string
  action: FileChangeAction
  absoluteFilePath: string
  keepCache?: boolean
  logger: Logger
  skipRecovery?: boolean
  rootDirectory: string
}

/**
 * Represents a resource registered in the dev server
 */
export interface Resource {
  id: string
  [key: string]: any
}
