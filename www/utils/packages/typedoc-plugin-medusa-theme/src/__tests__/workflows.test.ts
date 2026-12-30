import {
  Comment,
  CommentTag,
  DeclarationReflection,
  DocumentReflection,
  ProjectReflection,
} from "typedoc"
import { getHookChildren } from "utils"
import { describe, expect, it } from "vitest"
import { getBlocks, getSection, render, renderReferences } from "./render.js"

const files = {
  "index.ts": `
export type ExportedWorkflow<TInput, TOutput> = { in: TInput; out: TOutput }
export type StepFunctionReturnConfig<T> = { config: T }

/** The workflow's input. */
export interface CreateCartInput {
  /** The customer's ID. */
  customer_id: string
}
/** A cart. */
export interface Cart {
  /** The cart's ID. */
  id: string
}

/**
 * Create a cart.
 * @function
 * @since 2.0.0
 * @deprecated Use another workflow.
 */
export declare const createCartWorkflow: {
  (container?: string): { run: string } & ExportedWorkflow<CreateCartInput, Cart>
  runAsStep: () => void
  hooks: {
    /**
     * Runs after the cart is created.
     */
    cartCreated: (input: Cart) => void
    /** Validate the cart. */
    validate: (input: Cart) => void
  }
}

/**
 * Create carts.
 * @summary Create one or more carts.
 */
export declare function createCartsStep(
  input: CreateCartInput
): StepFunctionReturnConfig<Cart> & Cart
`,
}

type DocumentOptions = {
  modifiers?: `@${string}`[]
  tags?: Record<`@${string}`, string>
  children?: DocumentReflection[]
}

function createDocument(
  parent: DeclarationReflection,
  name: string,
  { modifiers = [], tags = {}, children }: DocumentOptions = {}
): DocumentReflection {
  const document = new DocumentReflection(name, parent, [], {})
  document.comment = new Comment(
    [],
    Object.entries(tags).map(
      ([tag, text]) =>
        new CommentTag(tag as `@${string}`, [{ kind: "text", text }])
    ),
    new Set(modifiers)
  )
  document.children = children
  return document
}

/** Add the details that `typedoc-plugin-workflows` attaches to workflows. */
function addWorkflowDetails(project: ProjectReflection) {
  const workflow = project.getChildByName(
    "createCartWorkflow"
  ) as DeclarationReflection
  workflow.documents = [
    createDocument(workflow, "createCartsStep", {
      modifiers: ["@step"],
      tags: { "@workflowDepth": "1" },
    }),
    createDocument(workflow, "when", {
      modifiers: ["@when"],
      tags: { "@workflowDepth": "2", "@whenCondition": "!!input" },
      children: [
        createDocument(workflow, "validate", {
          modifiers: ["@hook"],
          tags: { "@workflowDepth": "2" },
        }),
      ],
    }),
    createDocument(workflow, "createCartWorkflow", {
      modifiers: ["@workflowStep"],
    }),
    createDocument(workflow, "cartCreated", {
      modifiers: ["@hook"],
      tags: { "@workflowDepth": "4" },
    }),
  ]

  const hook = getHookChildren(workflow).find(
    ({ name }) => name === "cartCreated"
  )
  hook!.comment ??= new Comment()
  hook!.comment.blockTags.push(
    new CommentTag("@example", [
      { kind: "code", text: "createCartWorkflow.hooks.cartCreated(handler)" },
    ])
  )

  workflow.comment ??= new Comment()
  const tags: [`@${string}`, string][] = [
    ["@workflowLock", "input.id --- acquireLockStep({ key: input.id })"],
    [
      "@workflowEvent",
      "cart.created -- A cart is created. -- ```ts\n{ id }\n``` -- since: 2.1.0",
    ],
    [
      "@workflowEvent",
      "cart.added -- Old. -- {} -- deprecated -- Use cart.created. -- since: 2.0.0",
    ],
    ["@workflowEvent", "cart.old -- Old. -- {} -- deprecated -- since: 2.0.0"],
    ["@workflowEvent", "cart.older -- Old. -- {} -- deprecated"],
  ]
  workflow.comment.blockTags.push(
    ...tags.map(([tag, text]) => new CommentTag(tag, [{ kind: "text", text }]))
  )
}

const renderWorkflow = async () =>
  renderReferences({
    files,
    prepare: addWorkflowDetails,
    formatting: { _index: { showSourceCodeLink: true } },
  }).then(({ getPage }) => getPage("_index.json"))

describe("workflows", () => {
  it("shows the workflow's notes, source, and generated examples", async () => {
    const page = await renderWorkflow()

    expect(getSection(page, "createcartworkflow")).toEqual([
      { kind: "markdown", html: "Create a cart." },
      {
        kind: "note",
        variant: "note",
        title: "Deprecated",
        html: "Use another workflow.",
      },
      {
        kind: "note",
        variant: "note",
        html: expect.stringContaining("Medusa v2.0.0"),
      },
      {
        kind: "note",
        variant: "note",
        html: expect.stringContaining("you must acquire a lock"),
      },
      {
        kind: "sourceCodeLink",
        link: expect.stringContaining("https://github.com/index.ts#L"),
      },
    ])

    const [{ tabs }] = getBlocks(page, "codeTabs")
    expect(tabs.map(({ label }) => label)).toEqual([
      "API Route",
      "Subscriber",
      "Scheduled Job",
      "Another Workflow",
    ])
    expect(tabs[0].code).toContain("await createCartWorkflow(req.scope)")
    expect(tabs[0].code).toMatch(/customer_id"?: /)
    expect(tabs[3].code).toContain("const result = createCartWorkflow")
    expect(tabs[3].code).toContain(".runAsStep({")
    expect(tabs[3].code).toContain("// acquireLockStep({ key: input.id })")
    expect(tabs[3].code).toContain("// releaseLockStep({ key: input.id })")
  })

  it("shows the workflow's steps", async () => {
    const page = await renderWorkflow()

    expect(getBlocks(page, "workflowDiagram")).toEqual([
      {
        kind: "workflowDiagram",
        workflow: {
          name: "createCartWorkflow",
          steps: [
            {
              type: "step",
              name: "createCartsStep",
              description: expect.any(String),
              link: "/references/_index.json#createcartsstep",
              depth: 1,
            },
            {
              type: "when",
              name: "when",
              condition: "!!input",
              depth: 2,
              steps: [
                {
                  type: "hook",
                  name: "validate",
                  description: "",
                  link: "#validate",
                  depth: 2,
                },
              ],
            },
            expect.objectContaining({
              type: "workflow",
              name: "createCartWorkflow",
              depth: 2,
            }),
            expect.objectContaining({ type: "hook", link: "#cartCreated" }),
          ],
        },
      },
    ])
  })

  it("shows the workflow's input and output", async () => {
    const page = await renderWorkflow()

    expect(getSection(page, "createcartworkflow-input")).toMatchObject([
      {
        sectionTitle: "createCartWorkflow",
        openedLevel: 1,
        types: [
          {
            name: "CreateCartInput",
            description: "The workflow's input.",
            children: [{ name: "customer_id" }],
          },
        ],
      },
    ])
    expect(getSection(page, "createcartworkflow-output")).toMatchObject([
      { types: [{ name: "Cart", children: [{ name: "id" }] }] },
    ])
  })

  it("shows direct and nested hooks", async () => {
    const page = await renderWorkflow()

    expect(getSection(page, "validate")).toMatchObject([
      { kind: "markdown", html: "Validate the cart." },
      { kind: "note", html: expect.stringContaining("nested within a [when]") },
      { kind: "markdown" },
      {
        kind: "typeList",
        sectionTitle: "validate",
        types: [{ name: "input" }],
      },
    ])
    expect(getSection(page, "cartcreated")).toEqual([
      { kind: "markdown", html: "Runs after the cart is created." },
    ])
    expect(page.blocks).toContainEqual({
      kind: "markdown",
      html: "```ts\ncreateCartWorkflow.hooks.cartCreated(handler)\n```",
    })
  })

  it("shows the emitted events", async () => {
    const page = await renderWorkflow()

    expect(getBlocks(page, "workflowEvents")).toEqual([
      {
        kind: "workflowEvents",
        events: [
          {
            name: "cart.created",
            description: "A cart is created.",
            payload: "{ id }",
            since: "2.1.0",
          },
          {
            name: "cart.added",
            description: "Old.",
            payload: "{}",
            deprecated: true,
            deprecatedMessage: "Use cart.created.",
            since: "2.0.0",
          },
          {
            name: "cart.old",
            description: "Old.",
            payload: "{}",
            deprecated: true,
            since: "2.0.0",
          },
          {
            name: "cart.older",
            description: "Old.",
            payload: "{}",
            deprecated: true,
          },
        ],
      },
    ])
  })

  it("renders workflows in markdown", async () => {
    const { output } = await render({
      files,
      prepare: addWorkflowDetails,
      options: {
        formatting: {
          "*": {
            parameterStyle: "component",
            parameterComponent: "TypeList",
            workflowDiagramComponent: "WorkflowDiagram",
          },
        },
      },
    })
    const page = output["README.md"]

    expect(page).toContain(
      `<WorkflowDiagram workflow={{"name":"createCartWorkflow"`
    )
    expect(page).toMatch(/#### Input\n\n<TypeList types=/)
    expect(page).toContain(`<Tooltip text="Use cart.created.">`)
    expect(page).not.toContain(`<Tooltip text="deprecated">`)
    expect(page).not.toContain(`<Tooltip text="since:`)
  })
})

describe("workflow steps", () => {
  it("shows the step's generated example and input", async () => {
    const page = await renderWorkflow()

    expect(getSection(page, "createcartsstep")).toEqual([
      { kind: "markdown", html: "Create carts." },
      {
        kind: "markdown",
        html: expect.stringMatching(
          /^```ts title="src\/workflows\/my-workflow\.ts"\n[\s\S]*const data = createCartsStep\({/
        ),
      },
    ])
    expect(getSection(page, "createcartsstep-input")).toMatchObject([
      { openedLevel: 1, types: [{ name: "CreateCartInput" }] },
    ])
  })
})
