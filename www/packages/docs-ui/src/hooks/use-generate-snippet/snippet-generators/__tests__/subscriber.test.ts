import { describe, expect, it } from "vitest"
import { subscriberSnippetGenerator } from "../subscriber"

describe("subscriberSnippetGenerator", () => {
  it("generates a subscriber from a payload object", () => {
    expect(
      subscriberSnippetGenerator({
        event: "order.return-requested",
        payload: { id: "test", quantity: 1, items: [{}] },
      })
    )
      .toBe(`import { SubscriberArgs, type SubscriberConfig } from "@medusajs/framework"

export default async function orderReturnRequestedHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  id: string,
  quantity: number,
  items: object[]
}>) {
  // TODO handle event
}

export const config: SubscriberConfig = {
  event: "order.return-requested",
}`)
  })

  it("generates a subscriber from a payload string", () => {
    expect(
      subscriberSnippetGenerator({
        event: "order.placed",
        payload: "{\n  id, // The ID of the order\n}",
      })
    ).toContain("SubscriberArgs<{\n  id: string\n}>")
  })
})
