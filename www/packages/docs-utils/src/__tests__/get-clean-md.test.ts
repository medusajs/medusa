import { describe, expect, it } from "vitest"
import { getCleanMd } from "../get-clean-md.js"
import { globalConfig } from "../global-config.js"

const clean = (content: string) =>
  getCleanMd({
    file: content,
    type: "content",
  })

describe("getCleanMd", () => {
  describe("MDX expressions", () => {
    it("resolves expressions referencing the docs config", async () => {
      const md = await clean(
        `Medusa's current version is v{config.version.number}.`
      )

      expect(md.trim()).toBe(
        `Medusa's current version is v${globalConfig.version!.number}.`
      )
    })

    it("resolves expressions referencing constants exported by the page", async () => {
      const md = await clean(
        [
          "export const releaseNoteText = `Read the [Release Notes](${config.version.releaseUrl}).`",
          "",
          "{releaseNoteText}",
        ].join("\n")
      )

      expect(md.trim()).toBe(
        `Read the [Release Notes](${globalConfig.version!.releaseUrl}).`
      )
    })

    it("resolves constants declared after their usage", async () => {
      const md = await clean(
        ["Hello {name}!", "", 'export const name = "World"'].join("\n")
      )

      expect(md.trim()).toBe("Hello World!")
    })

    it("resolves values passed through the scope option", async () => {
      const withScope = await getCleanMd({
        file: `The answer is {custom.answer}.`,
        type: "content",
        scope: { custom: { answer: 42 } },
      })

      expect(withScope.trim()).toBe("The answer is 42.")
    })

    it("removes expressions that can't be resolved instead of leaking them", async () => {
      const md = await clean(`Version {someUnknownVariable} here.`)

      expect(md).not.toContain("someUnknownVariable")
      expect(md).not.toContain("{")
    })

    it("resolves the OS shortcut component", async () => {
      const md = await clean(
        "Press <Kbd><OsShortcut /></Kbd> + <Kbd>K</Kbd>, or <Kbd><OsShortcut />E</Kbd>."
      )

      expect(md.trim()).toBe(
        "Press <Kbd>⌘</Kbd> + <Kbd>K</Kbd>, or <Kbd>⌘E</Kbd>."
      )
    })

    it("doesn't call functions that aren't in the scope", async () => {
      const md = await clean(
        'A {toString()} B {config.constructor.constructor("return 1")()} C'
      )

      expect(md.trim()).toBe("A  B  C")
    })

    it("removes MDX comments", async () => {
      const md = await clean(["{/* a comment */}", "", "Content."].join("\n"))

      expect(md.trim()).toBe("Content.")
    })

    it("resolves the page title in the main heading", async () => {
      const md = await clean(
        [
          "export const metadata = {",
          "  title: `${pageNumber} Updating Medusa`,",
          "}",
          "",
          "# {metadata.title}",
        ].join("\n")
      )

      expect(md.trim()).toBe("# Updating Medusa")
    })
  })

  describe("code block meta", () => {
    it("removes UI-only meta from code blocks", async () => {
      const md = await clean(
        ["```bash npx2yarn", "npx medusa -v", "```"].join("\n")
      )

      expect(md.trim()).toBe(["```bash", "npx medusa -v", "```"].join("\n"))
    })

    it("keeps the title meta", async () => {
      const md = await clean(
        [
          '```ts title="src/jobs/hello-world.ts" highlights={highlights}',
          "const a = 1",
          "```",
        ].join("\n")
      )

      expect(md.trim()).toBe(
        ['```ts title="src/jobs/hello-world.ts"', "const a = 1", "```"].join(
          "\n"
        )
      )
    })
  })
  describe("injected Markdown components", () => {
    it("replaces the component with the passed Markdown", async () => {
      const content = [
        "## Cloud Plans",
        "",
        "- Deploy from [GitHub](https://docs.medusajs.com/cloud/projects)",
        "",
        "| Feature | Develop | Launch |",
        "| --- | --- | --- |",
        "| Orders | Unlimited | 1<br />2 |",
      ].join("\n")

      const md = await getCleanMd({
        file: ["# Pricing", "", "<PricingContent />"].join("\n"),
        type: "content",
        parserOptions: { PricingContent: { content } },
      })

      expect(md.trim()).toBe(["# Pricing", "", content].join("\n"))
    })

    it("removes the component when no Markdown is passed", async () => {
      const md = await clean(["# Pricing", "", "<PricingContent />"].join("\n"))

      expect(md.trim()).toBe("# Pricing")
    })
  })

  describe("tables", () => {
    const table = (cells: string[]) =>
      [
        "<Table>",
        "  <Table.Header>",
        "    <Table.Row>",
        ...cells.map((_, i) =>
          [
            "      <Table.HeaderCell>",
            `      Column ${i + 1}`,
            "      </Table.HeaderCell>",
          ].join("\n")
        ),
        "    </Table.Row>",
        "  </Table.Header>",
        "  <Table.Body>",
        "    <Table.Row>",
        ...cells.map((cell) =>
          ["      <Table.Cell>", "", cell, "", "      </Table.Cell>"].join("\n")
        ),
        "    </Table.Row>",
        "  </Table.Body>",
        "</Table>",
      ].join("\n")

    it("keeps all the inline content of a cell", async () => {
      const md = await clean(
        table([
          "      `-o <id>`, `--organization <id>`",
          "      The [ID of the organization](https://example.com/org) that the environment belongs to.",
        ])
      )

      expect(md.trim()).toBe(
        [
          "|Column 1|Column 2|",
          "|---|---|",
          "|`-o <id>`, `--organization <id>`|The [ID of the organization](https://example.com/org) that the environment belongs to.|",
        ].join("\n")
      )
    })

    it("escapes pipes in a cell", async () => {
      const md = await clean(table(["      `<backend|storefront>` or a|b"]))

      expect(md.trim()).toBe(
        ["|Column 1|", "|---|", "|`<backend\\|storefront>` or a\\|b|"].join(
          "\n"
        )
      )
    })

    it("joins the paragraphs of a cell", async () => {
      const md = await clean(
        table(["      First paragraph.\n\n      Second **paragraph**."])
      )

      expect(md.trim()).toBe(
        [
          "|Column 1|",
          "|---|",
          "|First paragraph. Second **paragraph**.|",
        ].join("\n")
      )
    })
  })
})
