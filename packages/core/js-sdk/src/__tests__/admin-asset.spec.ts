import { Asset } from "../admin/asset"
import { Client } from "../client"

describe("Admin asset", () => {
  let asset: Asset
  let fetchSpy: jest.SpyInstance

  beforeEach(() => {
    const client = new Client({ baseUrl: "https://someurl.com" })
    fetchSpy = jest.spyOn(client, "fetch").mockResolvedValue({} as any)
    asset = new Asset(client)
  })

  it("should send the expected requests for each method", async () => {
    await asset.list({ q: "shirt" })
    await asset.retrieve("asset_1", { fields: "id" })
    await asset.update("asset_1", { alt_text: "A shirt" })
    await asset.listReferences("asset_1", { reference: "product_image" })
    await asset.deleteReference("asset_1", "assetref_1")

    expect(fetchSpy.mock.calls).toEqual([
      ["/admin/assets", { query: { q: "shirt" } }],
      ["/admin/assets/asset_1", { query: { fields: "id" } }],
      [
        "/admin/assets/asset_1",
        { method: "POST", body: { alt_text: "A shirt" } },
      ],
      [
        "/admin/assets/asset_1/references",
        { query: { reference: "product_image" } },
      ],
      ["/admin/assets/asset_1/references/assetref_1", { method: "DELETE" }],
    ])
  })
})
