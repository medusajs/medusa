import path from "path"

/**
 * Converts the tsconfig "baseUrl" and "paths" options into the
 * "jsc.baseUrl" and "jsc.paths" options accepted by SWC, so that
 * path aliases are rewritten to relative imports in the output.
 *
 * When "baseUrl" is not defined, TypeScript resolves "paths" relative
 * to the tsconfig file. SWC requires a baseUrl, so we fall back to
 * the plugin directory.
 */
export function getSwcPathsConfig(
  options: {
    baseUrl?: string
    paths?: Record<string, string[]>
    pathsBasePath?: unknown
  },
  directory: string
): { baseUrl: string; paths?: Record<string, string[]> } {
  const baseUrl = options.baseUrl
    ? path.resolve(directory, options.baseUrl)
    : typeof options.pathsBasePath === "string"
      ? options.pathsBasePath
      : directory

  const hasPaths = !!options.paths && Object.keys(options.paths).length > 0
  return hasPaths ? { baseUrl, paths: options.paths } : { baseUrl }
}
