import { existsSync } from "fs"
import { fileURLToPath } from "url"
import { describe, expect, it, vi } from "vitest"
import { load as apiIgnore } from "../api-ignore.js"
import { load as eslintExample } from "../eslint-example.js"
import { load as parentIgnore } from "../parent-ignore.js"
import { load as signatureModifier } from "../signature-modifier.js"
import { convert } from "./project.js"
import { getSummary, getTag, getTree } from "./tree.js"

describe("api-ignore", () => {
  const files = {
    "index.ts": `
/** Hidden. @apiIgnore */
export const hidden = 1
/** Shown. */
export const shown = 1
`,
  }

  it("removes ignored items if enabled", async () => {
    const { project } = await convert({
      files,
      load: apiIgnore,
      options: { ignoreApi: true },
    })

    expect(getTree(project)).toEqual(["Variable shown"])
  })

  it("only removes the tag if disabled", async () => {
    const { project } = await convert({ files, load: apiIgnore })

    expect(getTree(project)).toEqual(["Variable hidden", "Variable shown"])
    expect(
      project.getChildByName("hidden")?.comment?.hasModifier("@apiIgnore")
    ).toBe(false)
  })
})

describe("parent-ignore", () => {
  const files = {
    "index.ts": `
/** @parentIgnore a,b */
export interface Item {
  a: string
  b: string
  c: string
}
`,
  }

  it("removes the listed children if enabled", async () => {
    const { project } = await convert({
      files,
      load: parentIgnore,
      options: { parentIgnore: true },
    })

    expect(getTree(project)).toEqual(["Interface Item", "Property Item.c"])
  })

  it("only removes the tag if disabled", async () => {
    const { project } = await convert({ files, load: parentIgnore })
    const item = project.getChildByName("Item")

    expect(getTree(project)).toHaveLength(4)
    expect(item?.comment?.getTag("@parentIgnore")).toBeUndefined()
  })
})

describe("signature-modifier", () => {
  it("removes hidden signatures", async () => {
    const { project } = await convert({
      load: signatureModifier,
      files: {
        "index.ts": `
/** Shown. */
export function run(input: string): void
/** Hidden. @hideSignature */
export function run(input: number): void
export function run(input: unknown): void {}
`,
      },
    })
    const signatures = project.getChildByName("run") as unknown as {
      signatures: { comment: Parameters<typeof getSummary>[0] }[]
    }

    expect(signatures.signatures.map((s) => getSummary(s.comment))).toEqual([
      "Shown.",
    ])
  })
})

describe("eslint-example", () => {
  const example = (lang: string) => `
/**
 * @example
 * \`\`\`${lang}
 * const a = 1;
 * \`\`\`
 */
export const ${lang} = 1
`
  const files = {
    "eslint.config.mjs": `export default [
  { files: ["**/*"], rules: { semi: ["error", "never"] } },
]`,
    "index.ts": example("ts") + example("tsx") + example("json"),
  }

  it("formats TypeScript examples and keeps their language", async () => {
    const { project } = await convert({
      files,
      load: eslintExample,
      options: { eslintPathName: "{root}/eslint.config.mjs" },
    })
    const getExample = (name: string) =>
      getTag(project.getChildByName(name)?.comment, "@example")

    // Typedoc doesn't wait for the plugin's async listener
    await vi.waitFor(
      () => {
        expect(getExample("ts")).toBe("```ts\nconst a = 1\n```")
        expect(getExample("tsx")).toBe("```tsx\nconst a = 1\n```")
      },
      { timeout: 20000 }
    )
    expect(getExample("json")).toBe("```json\nconst a = 1;\n```")
  })

  it("doesn't change examples without a configuration", async () => {
    const { project } = await convert({ files, load: eslintExample })

    expect(getTag(project.getChildByName("ts")?.comment, "@example")).toBe(
      "```ts\nconst a = 1;\n```"
    )
  })

  it("has a configuration to use in the documentation", () => {
    const configPath = fileURLToPath(
      new URL(
        "../../../../../apps/resources/.content.eslintrc.mjs",
        import.meta.url
      )
    )

    expect(existsSync(configPath)).toBe(true)
  })
})
