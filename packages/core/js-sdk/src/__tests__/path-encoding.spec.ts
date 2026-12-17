import { ApiKey } from "../admin/api-key"
import { Auth } from "../auth"
import { Client } from "../client"
import { Store } from "../store"

describe("Path parameter encoding", () => {
  let apiKey: ApiKey
  let store: Store
  let auth: Auth
  let fetchSpy: jest.SpyInstance

  beforeEach(() => {
    const config = { baseUrl: "https://someurl.com", apiKey: "test-key" }
    const client = new Client(config)
    apiKey = new ApiKey(client)
    store = new Store(client)
    auth = new Auth(client, config)
    fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => Response.json({}))
  })

  afterEach(() => {
    fetchSpy.mockRestore()
  })

  const requestedUrl = () => (fetchSpy.mock.calls[0][0] as URL).toString()

  it("should encode a path parameter containing slashes", async () => {
    await apiKey.delete("../../../admin/users/usr_1")

    expect(fetchSpy.mock.calls[0][1].method).toEqual("DELETE")
    expect(requestedUrl()).toEqual(
      "https://someurl.com/admin/api-keys/..%2F..%2F..%2Fadmin%2Fusers%2Fusr_1"
    )
  })

  it("should encode a path parameter containing slashes in nested routes", async () => {
    await apiKey.revoke("../../../admin/users/usr_1/invites")

    expect(requestedUrl()).toEqual(
      "https://someurl.com/admin/api-keys/..%2F..%2F..%2Fadmin%2Fusers%2Fusr_1%2Finvites/revoke"
    )
  })

  it("should encode reserved characters in a path parameter", async () => {
    await store.cart.retrieve("cart_1?fields=*items#x")

    expect(requestedUrl()).toEqual(
      "https://someurl.com/store/carts/cart_1%3Ffields%3D*items%23x"
    )
  })

  it("should encode the auth actor and provider", async () => {
    await auth.resetPassword("../admin", "emailpass", {
      identifier: "test@test.com",
    })

    expect(requestedUrl()).toEqual(
      "https://someurl.com/auth/..%2Fadmin/emailpass/reset-password"
    )
  })
})
