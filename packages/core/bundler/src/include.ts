import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  realpathSync,
  statSync,
} from "fs"
import path from "path"

/**
 * Copies the files `bundle.include` matches into the output, where the running
 * bundle looks for them: a file of the app (or of a package linked into the
 * project) next to the bundle at the same relative path, a file of an
 * installed package under the output's `node_modules` at its real location
 * (the `nm:` layout, so pnpm's `.pnpm` folders and symlinked packages land
 * where the copied package lives). Files already in the output are left alone.
 */
export function copyIncludedFiles({
  patterns,
  directory,
  outDir,
  nodeModulesRoot,
  logger,
}: {
  patterns: string[]
  directory: string
  outDir: string
  nodeModulesRoot: string
  logger: { info(message: string): void; warn(message: string): void }
}): { files: number } {
  const root = realpathSync(directory)
  const projectModules = path.join(root, "node_modules")
  const outModules = path.join(outDir, "node_modules")
  const within = (dir: string, file: string) => file.startsWith(dir + path.sep)

  for (const pattern of patterns) {
    if (
      path.isAbsolute(pattern) ||
      path.win32.isAbsolute(pattern) ||
      pattern.split(/[\\/]/).includes("..")
    ) {
      throw new Error(
        `bundle.include: "${pattern}" must be relative to the project root and can't contain "..".`
      )
    }
  }

  let files = 0
  let bytes = 0
  for (const pattern of patterns) {
    const matched = new Set<string>()
    for (const match of globSync(pattern, { cwd: directory })) {
      const real = realpathSync(path.join(directory, match))
      if (statSync(real).isFile()) {
        matched.add(real)
      }
    }
    if (!matched.size) {
      logger.warn(`bundle.include: "${pattern}" matches no files`)
      continue
    }
    for (const file of matched) {
      const destination = within(nodeModulesRoot, file)
        ? path.join(outModules, path.relative(nodeModulesRoot, file))
        : within(projectModules, file)
          ? path.join(outModules, path.relative(projectModules, file))
          : within(root, file)
            ? path.join(outDir, path.relative(root, file))
            : undefined
      if (!destination) {
        logger.warn(
          `bundle.include: ${file} is outside the project and its node_modules, and is not copied`
        )
      } else if (!existsSync(destination)) {
        mkdirSync(path.dirname(destination), { recursive: true })
        copyFileSync(file, destination)
        files++
        bytes += statSync(file).size
      }
    }
  }
  if (files) {
    logger.info(
      `Copied ${files} files from bundle.include (${Math.max(
        1,
        Math.round(bytes / 1024)
      )} KB)`
    )
  }
  return { files }
}
