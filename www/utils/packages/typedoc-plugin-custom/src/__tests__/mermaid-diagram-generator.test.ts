import { describe, expect, it } from "vitest"
import { MermaidDiagramGenerator } from "../mermaid-diagram-generator.js"
import { convert } from "./project.js"
import { getSummary } from "./tree.js"

const files = {
  "index.ts": `
declare function OneToOne(): PropertyDecorator
declare function OneToMany(): PropertyDecorator
declare function ManyToOne(): PropertyDecorator
declare function ManyToMany(): PropertyDecorator
export class Address { city = "" }
export class Region { name = "" }
export class Tag { value = "" }
export class Cart {
  @OneToOne()
  address!: Address
  @ManyToOne()
  region!: Region | null
  @ManyToMany()
  tag!: Tag
  undecorated!: Item
}
export class Item {
  @ManyToOne()
  cart!: Cart
}
`,
}

async function getDiagram(options: Record<string, unknown>) {
  const { project } = await convert({
    files,
    options,
    load: (app) => {
      new MermaidDiagramGenerator(app)
    },
  })

  return getSummary(project.comment)
}

describe("MermaidDiagramGenerator", () => {
  it("adds a diagram of the decorated relations", async () => {
    const diagram = await getDiagram({
      generateModelsDiagram: true,
      diagramAddToFile: "{root}/index.ts",
    })

    expect(diagram).toBe(`## Relations Overview

\`\`\`mermaid
erDiagram
\tCart ||--|| Address : address
\tCart }|--|| Region : region
\tCart }|--|{ Tag : tag
\tItem }|--|| Cart : cart

\`\`\``)
  })

  it.each([
    ["disabled", { diagramAddToFile: "{root}/index.ts" }],
    ["without a file", { generateModelsDiagram: true }],
    [
      "with a missing file",
      { generateModelsDiagram: true, diagramAddToFile: "{root}/none.ts" },
    ],
  ])("doesn't add a diagram %s", async (_name, options) => {
    expect(await getDiagram(options)).toBe("")
  })
})
