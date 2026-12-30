import { describe, expect, it } from "vitest"
import { createProject } from "../../__tests__/project.js"
import readFiles from "../read-files.js"

describe("readFiles", () => {
  it("reads a single file", () => {
    const project = createProject({ "components/button.tsx": "button" })
    const filePath = project.resolve("components/button.tsx")

    expect([...readFiles(filePath)]).toEqual([[filePath, "button"]])
  })

  it("reads the component files of a directory and its sub-directories", () => {
    const project = createProject({
      "components/button.tsx": "button",
      "components/nested/input.jsx": "input",
      "components/index.ts": "index",
      "components/button.spec.tsx": "spec",
      "components/nested/input.stories.tsx": "stories",
    })
    const files = readFiles(project.resolve("components"))

    expect(Object.fromEntries(files)).toEqual({
      [project.resolve("components/button.tsx")]: "button",
      [project.resolve("components/nested/input.jsx")]: "input",
    })
  })

  it("throws if the path doesn't exist", () => {
    expect(() => readFiles(createProject().resolve("missing"))).toThrow(
      "ENOENT"
    )
  })
})
