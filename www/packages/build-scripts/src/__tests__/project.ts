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
import { vi } from "vitest"

/**
 * Creates a temporary docs project and makes it the current directory.
 */
export const createProject = (files: Record<string, string>) => {
  const root = mkdtempSync(path.join(tmpdir(), "build-scripts-"))
  const resolve = (file: string) => path.join(root, file)

  Object.entries(files).forEach(([file, content]) => {
    mkdirSync(path.dirname(resolve(file)), { recursive: true })
    writeFileSync(resolve(file), content)
  })
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(root)

  return {
    root,
    resolve,
    exists: (file: string) => existsSync(resolve(file)),
    read: (file: string) => readFileSync(resolve(file), "utf-8"),
    cleanup: () => {
      cwd.mockRestore()
      rmSync(root, { recursive: true })
    },
  }
}

export type Project = ReturnType<typeof createProject>
