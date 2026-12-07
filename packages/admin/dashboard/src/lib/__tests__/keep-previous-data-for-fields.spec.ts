import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { describe, expect, it } from "vitest"
import { keepPreviousDataForFields } from "../keep-previous-data-for-fields"

const observe = async (client: QueryClient, query: Record<string, any>) => {
  const observer = new QueryObserver(client, {
    queryKey: ["promotions", "list", { query }],
    queryFn: async () => ({ fields: query.fields, offset: query.offset }),
    placeholderData: keepPreviousDataForFields(query.fields),
  })
  return observer
}

describe("keepPreviousDataForFields", () => {
  it("keeps the previous rows when only the other params change", async () => {
    const client = new QueryClient()
    const observer = await observe(client, { fields: "id,status", offset: 0 })
    const unsubscribe = observer.subscribe(() => {})
    await client.fetchQuery({
      queryKey: [
        "promotions",
        "list",
        { query: { fields: "id,status", offset: 0 } },
      ],
      queryFn: async () => ({ fields: "id,status", offset: 0 }),
    })

    observer.setOptions({
      queryKey: [
        "promotions",
        "list",
        { query: { fields: "id,status", offset: 20 } },
      ],
      queryFn: () => new Promise(() => {}),
      placeholderData: keepPreviousDataForFields("id,status"),
    })

    const result = observer.getCurrentResult()
    expect(result.isPlaceholderData).toBe(true)
    expect(result.data).toEqual({ fields: "id,status", offset: 0 })
    unsubscribe()
  })

  it("drops the previous rows when the fields change", async () => {
    const client = new QueryClient()
    const observer = await observe(client, { fields: "id", offset: 0 })
    const unsubscribe = observer.subscribe(() => {})
    await client.fetchQuery({
      queryKey: ["promotions", "list", { query: { fields: "id", offset: 0 } }],
      queryFn: async () => ({ fields: "id", offset: 0 }),
    })

    observer.setOptions({
      queryKey: [
        "promotions",
        "list",
        { query: { fields: "id,status", offset: 0 } },
      ],
      queryFn: () => new Promise(() => {}),
      placeholderData: keepPreviousDataForFields("id,status"),
    })

    const result = observer.getCurrentResult()
    expect(result.isPlaceholderData).toBe(false)
    expect(result.data).toBeUndefined()
    unsubscribe()
  })
})
