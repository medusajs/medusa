import type { ExampleRegistry } from "types"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { uiRehypePlugin } from "../index.js"
import { compileMdx, createProject } from "./utils.js"

const content = `<ComponentExample name="button-demo">

Content

</ComponentExample>

<ComponentReference mainComponent="Button" />`
const files = {
  "examples/button-demo.tsx": "export default function Demo() {\n}\n",
  "specs/components/Button/Button.json": `{"displayName":"Button"}`,
}

let project: ReturnType<typeof createProject>

beforeEach(() => {
  project = createProject(files)
  vi.spyOn(process, "cwd").mockReturnValue(project.root)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  project.cleanup()
})

const transform = async (options = {}, source = content) =>
  compileMdx(source, {
    rehypePlugins: [
      [
        uiRehypePlugin,
        {
          exampleRegistry: {
            "button-demo": { file: "examples/button-demo.tsx" },
          } as unknown as ExampleRegistry,
          specsIndex: { Button: ["Button.json"] },
          ...options,
        },
      ],
    ],
  })

const expectTransformed = (output: string) => {
  expect(output).toContain("examples/button-demo.tsx")
  expect(output).toContain("export function Demo() {")
  expect(output).not.toContain("export default function Demo")
  expect(output).toContain("displayName")
}

describe("uiRehypePlugin", () => {
  it("adds the examples and specs from the file system", async () => {
    expectTransformed(await transform())
  })

  it("adds the examples and specs from the remote URL", async () => {
    const mockFetch = vi.fn(async (url: string) => {
      const file = url.replace("https://r2.com/", "") as keyof typeof files
      return files[file]
        ? new Response(files[file])
        : new Response("", { status: 404 })
    })
    vi.stubGlobal("fetch", mockFetch)
    vi.mocked(process.cwd).mockReturnValue("/missing")
    expectTransformed(await transform({ specsBaseUrl: "https://r2.com" }))
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it("logs an error for unknown examples", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    await expect(
      transform({}, `<ComponentExample name="missing" />`)
    ).resolves.toBeDefined()
    expect(error).toHaveBeenCalledOnce()
  })
})
