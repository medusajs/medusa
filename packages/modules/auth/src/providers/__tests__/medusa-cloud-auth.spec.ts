import { MedusaCloudAuthService } from "../medusa-cloud-auth"

jest.mock("@medusajs/oidc", () => ({
  getMedusaOidcToken: jest.fn(async () => "oidc_token"),
}))

const options = {
  oauth_authorize_endpoint: "https://cloud.test/oauth/authorize",
  oauth_token_endpoint: "https://cloud.test/oauth/token",
  oauth_jwks_uri: "https://cloud.test/.well-known/jwks.json",
  oauth_audience: "env-handle",
  environment_handle: "env-handle",
  callback_url: "https://backend.test/app/login?auth_provider=cloud",
  disabled: false,
}

// What the provider sends to the token endpoint for a callback
const tokenRequest = async (extra: Record<string, string> = {}) => {
  const fetchImpl = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      new Response(JSON.stringify({ id_token: "id" }), { status: 200 })
    )
  const provider = new MedusaCloudAuthService(
    { logger: { warn: jest.fn() } as any },
    { ...options, ...extra }
  )
  jest
    .spyOn(provider, "verify_")
    .mockResolvedValue({ success: true, authIdentity: {} as any, claims: {} })

  const result = await provider.validateCallback(
    { query: { code: "code1", state: "state1" } },
    { getState: async () => ({ callback_url: options.callback_url }) } as any
  )
  expect(result.success).toBe(true)

  const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit]
  return Object.fromEntries(new URLSearchParams(init.body as string))
}

describe("MedusaCloudAuthService", () => {
  afterEach(() => jest.restoreAllMocks())

  it("authenticates with the API key when it has one", async () => {
    const body = await tokenRequest({ api_key: "key" })
    expect(body).toMatchObject({ client_id: "env-handle", client_secret: "key" })
    expect(body).not.toHaveProperty("client_assertion")
  })

  it("prefers the OAuth client secret to the API key", async () => {
    const body = await tokenRequest({
      api_key: "key",
      oauth_client_secret: "secret",
    })
    expect(body.client_secret).toBe("secret")
  })

  it("authenticates with a Medusa OIDC token without a secret", async () => {
    const body = await tokenRequest()
    expect(body).toEqual({
      client_id: "env-handle",
      client_assertion_type:
        "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      client_assertion: "oidc_token",
      code: "code1",
      redirect_uri: options.callback_url,
      grant_type: "authorization_code",
    })
  })
})
