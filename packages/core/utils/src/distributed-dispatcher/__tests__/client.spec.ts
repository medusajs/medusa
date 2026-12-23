import { fromPg, statementName } from "../postgres"

describe("fromPg", () => {
  it("sends a named statement with preparedStatements", async () => {
    const calls: unknown[] = []
    const client = fromPg(
      {
        query: async (sql: unknown) => {
          calls.push(sql)
          return { rows: [{ one: 1 }], rowCount: null }
        },
      },
      { preparedStatements: true }
    )

    await expect(client.query("SELECT $1", [1])).resolves.toEqual({
      rows: [{ one: 1 }],
      rowCount: 0,
    })
    expect(calls).toEqual([
      { name: statementName("SELECT $1"), text: "SELECT $1", values: [1] },
    ])
  })
})
