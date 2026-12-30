import { beforeEach, describe, expect, it, vi } from "vitest"
import { CommonCliOptions } from "../../types/index.js"
import runGitChanges from "../run-git-changes.js"
import runGitCommit from "../run-git-commit.js"
import runRelease from "../run-release.js"
import run from "../run.js"

const { git, mockGenerator, runGenerator } = vi.hoisted(() => {
  const runGenerator = vi.fn()

  return {
    git: {
      getDiffFiles: vi.fn(),
      getCommitFiles: vi.fn(),
      getCommitFilesSinceRelease: vi.fn(),
      getCommitFilesSinceLastRelease: vi.fn(),
    },
    mockGenerator: (type: string) => ({
      default: class {
        constructor(private options: unknown) {}
        async run() {
          runGenerator(type, this.options)
        }
      },
    }),
    runGenerator,
  }
})

vi.mock("../../classes/helpers/git-manager.js", () => ({
  GitManager: class {
    constructor() {
      return git
    }
  },
}))
vi.mock("../../classes/generators/docblock.js", () => mockGenerator("docs"))
vi.mock("../../classes/generators/oas.js", () => mockGenerator("oas"))
vi.mock("../../classes/generators/events.js", () => mockGenerator("events"))
vi.mock("../../classes/generators/route-examples.js", () =>
  mockGenerator("route-examples")
)

const FILE = "packages/medusa/src/index.ts"
const OTHER_FILE = "www/apps/book/app/page.tsx"

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv("MONOREPO_ROOT_PATH", "/root")
  vi.spyOn(console, "log").mockImplementation(() => {})
})

describe("run", () => {
  it.each(["docs", "oas", "route-examples", "events"] as const)(
    "only runs the %s generator",
    async (type) => {
      await run(["a.ts"], { type, dryRun: true })

      expect(runGenerator.mock.calls).toEqual([
        [type, { paths: ["a.ts"], dryRun: true }],
      ])
    }
  )

  it("runs all generators", async () => {
    await run(["a.ts"], { type: "all" })

    expect(runGenerator.mock.calls.map(([type]) => type)).toEqual([
      "docs",
      "oas",
      "route-examples",
      "events",
    ])
  })
})

describe("git commands", () => {
  const options: CommonCliOptions = { type: "oas" }
  const setFiles = (files: string[]) => {
    git.getDiffFiles.mockResolvedValue(files)
    git.getCommitFiles.mockResolvedValue(
      files.map((filename) => ({ filename }))
    )
    git.getCommitFilesSinceRelease.mockResolvedValue(files)
    git.getCommitFilesSinceLastRelease.mockResolvedValue(files)
  }

  it.each([
    ["run:changes", () => runGitChanges(options)],
    ["run:commit", () => runGitCommit("sha", options)],
    ["run:release", () => runRelease(options)],
  ])("%s runs the generator on the changed files", async (_, command) => {
    setFiles([FILE])
    await command()

    expect(runGenerator.mock.calls).toEqual([
      ["oas", { paths: [`/root/${FILE}`] }],
    ])
  })

  it.each([
    ["run:commit", () => runGitCommit("sha", options)],
    ["run:release", () => runRelease(options)],
  ])("%s ignores files of other packages", async (_, command) => {
    setFiles([OTHER_FILE])
    await command()

    expect(runGenerator).not.toHaveBeenCalled()
  })

  it("run:release supports a specific tag", async () => {
    setFiles([FILE])
    await runRelease({ ...options, tag: "v2.0.0" })

    expect(git.getCommitFilesSinceRelease).toHaveBeenCalledWith("v2.0.0")
    expect(git.getCommitFilesSinceLastRelease).not.toHaveBeenCalled()
  })
})
