import { existsSync, rmSync, writeFileSync } from "fs"
import path from "path"

/**
 * Keeps the project's tsconfig from applying to its compiled output while
 * esbuild bundles it. esbuild uses the closest tsconfig.json above each file,
 * which for the files in `outDir` is the project's: its `paths` then resolve
 * an alias to the TypeScript source, and a file is bundled twice, compiled
 * and from source, each copy with its own state. At run time nothing reads
 * that tsconfig: the compiled files resolve an alias through `imports` in
 * package.json. An empty tsconfig.json in `outDir` for the time of the build
 * is the closest one, and esbuild looks no further.
 *
 * Returns what removes it again. A tsconfig.json already there is left alone.
 */
export function ignoreProjectTsconfig(outDir: string): () => void {
  const file = path.join(outDir, "tsconfig.json")
  if (existsSync(file)) {
    return () => {}
  }
  writeFileSync(file, "{}")
  return () => rmSync(file, { force: true })
}
