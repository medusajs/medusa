import { describe, expect, it } from "vitest"
import { getBlocks, render, renderReferences } from "./render.js"

const files = {
  "index.ts": `
/** @category Order */
export const OrderEvents = {
  /**
   * Emitted when an order is placed.
   * @eventName order.placed
   * @eventPayload
   * \`\`\`ts
   * { id }
   * \`\`\`
   * @workflows completeCartWorkflow, createOrderWorkflow, completeCartWorkflow
   * @since 2.1.0
   */
  PLACED: "order.placed",
  /**
   * Emitted when an order is edited.
   * @eventName order.edited
   * @deprecated Use order.updated.
   */
  EDITED: "order.edited",
  /** It has no name. */
  UNKNOWN: "order.unknown",
}

/** @category Cart */
export const CartEvents = {
  /**
   * Emitted when a cart is created.
   * @eventName cart.created
   */
  CREATED: "cart.created",
}

export const count = 1
`,
}

describe("events reference", () => {
  it("lists events by their category", async () => {
    const { getPage } = await renderReferences({
      files,
      formatting: { _index: { isEventsReference: true } },
    })
    const page = getPage("_index.json")

    expect(page.toc).toEqual([])
    expect(getBlocks(page, "eventsListing")).toEqual([
      {
        kind: "eventsListing",
        categories: [
          {
            title: "Cart",
            events: [
              {
                id: "cartcreated",
                name: "cart.created",
                description: "Emitted when a cart is created.",
              },
            ],
          },
          {
            title: "Order",
            events: [
              {
                id: "orderedited",
                name: "order.edited",
                description: "Emitted when an order is edited.",
                deprecated: true,
                deprecatedMessage: "Use order.updated.",
              },
              {
                id: "orderplaced",
                name: "order.placed",
                description: "Emitted when an order is placed.",
                payload: "```ts\n{ id }\n```",
                since: "2.1.0",
                workflows: [
                  {
                    name: "completeCartWorkflow",
                    href: "/references/medusa-workflows/completeCartWorkflow",
                  },
                  {
                    name: "createOrderWorkflow",
                    href: "/references/medusa-workflows/createOrderWorkflow",
                  },
                ],
              },
            ],
          },
        ],
      },
    ])
  })

  it("doesn't add a listing when there are no events", async () => {
    const { getPage } = await renderReferences({
      files: { "index.ts": "export const count = 1" },
      formatting: { _index: { isEventsReference: true } },
    })

    expect(getPage("_index.json").blocks).toEqual([])
  })

  it("lists events in markdown", async () => {
    const { output } = await render({
      files,
      options: { formatting: { "*": { isEventsReference: true } } },
    })
    const page = output["README.md"]

    expect(page.indexOf("## Cart Events")).toBeLessThan(
      page.indexOf("## Order Events")
    )
    expect(page).toContain("[order.placed](#orderplaced)")
    expect(page).toContain(
      `<Tooltip text="Use order.updated."><Badge variant="orange">Deprecated</Badge></Tooltip>`
    )
  })
})
