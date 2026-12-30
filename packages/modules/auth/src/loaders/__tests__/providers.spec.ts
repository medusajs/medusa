import { asValue } from "@medusajs/deps/awilix"
import { createMedusaContainer } from "@medusajs/utils"
import loadProviders from "../providers"
import AuthMfaProviderService from "../../services/mfa-provider"
import AuthVerificationProviderService from "../../services/verification-provider"
import { AuthProviderRegistrationPrefix } from "@types"

class MfaProviderWithoutIdentifier {
  readonly method = "missing_identifier"
}

class VerificationProviderWithoutIdentifier {
  readonly identifier = "missing_identifier"
}

describe("providers loader - MFA", () => {
  let container
  const logger = {
    error: jest.fn(),
  }

  beforeEach(() => {
    container = createMedusaContainer()
    container.register({
      logger: asValue(logger),
    })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it("rejects MFA providers without a static identifier", async () => {
    const err = await loadProviders({
      container,
      options: {
        mfa: {
          providers: [
            {
              resolve: {
                services: [MfaProviderWithoutIdentifier],
              },
              id: "missing_identifier",
            },
          ],
        },
      },
    } as any).catch((e) => e)

    expect(err).toBeTruthy()
    expect(err.message).toBe(
      "Trying to register an MFA provider without a provider identifier."
    )
  })

  it("returns a helpful error when an MFA method id is unknown", async () => {
    await loadProviders({
      container,
      options: {},
    } as any)

    const service = new AuthMfaProviderService((container as any).cradle)

    await expect(
      service.start("unknown", {
        auth_identity_id: "auth-id",
        provider: "unknown",
      })
    ).rejects.toThrow("Unable to retrieve the MFA method with id: unknown")

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining("AwilixResolutionError"),
      expect.any(Error)
    )
  })
})

describe("providers loader - Medusa Cloud", () => {
  const cloud = {
    oauth_authorize_endpoint: "https://cloud.test/oauth/authorize",
    oauth_token_endpoint: "https://cloud.test/oauth/token",
    oauth_jwks_uri: "https://cloud.test/.well-known/jwks.json",
    oauth_audience: "env-handle",
    environment_handle: "env-handle",
    callback_url: "https://backend.test/app/login?auth_provider=cloud",
  }

  const registersCloud = async (options: Record<string, unknown>) => {
    const container = createMedusaContainer()
    container.register({ logger: asValue({ error: jest.fn() }) })
    await loadProviders({ container, options: { cloud: options } } as any)
    return container.hasRegistration(AuthProviderRegistrationPrefix + "cloud")
  }

  it("registers the Cloud login with an API key, or without one for a Medusa OIDC token", async () => {
    expect(await registersCloud({ ...cloud, api_key: "key" })).toBe(true)
    expect(await registersCloud(cloud)).toBe(true)
  })

  it("leaves the Cloud login out without its endpoints", async () => {
    const { oauth_token_endpoint, ...withoutTokenEndpoint } = cloud
    expect(await registersCloud(withoutTokenEndpoint)).toBe(false)
  })
})

describe("providers loader - verification", () => {
  let container
  const logger = {
    error: jest.fn(),
  }

  beforeEach(() => {
    container = createMedusaContainer()
    container.register({
      logger: asValue(logger),
    })
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it("rejects verification providers without a static identifier", async () => {
    const err = await loadProviders({
      container,
      options: {
        verification: {
          providers: [
            {
              resolve: {
                services: [VerificationProviderWithoutIdentifier],
              },
              id: "missing_identifier",
            },
          ],
        },
      },
    } as any).catch((e) => e)

    expect(err).toBeTruthy()
    expect(err.message).toBe(
      "Trying to register a verification provider without a provider identifier."
    )
  })

  it("returns a helpful error when a verification provider id is unknown", async () => {
    await loadProviders({
      container,
      options: {},
    } as any)

    const service = new AuthVerificationProviderService(
      (container as any).cradle
    )

    await expect(
      service.request("unknown", {
        auth_identity_id: "auth-id",
        entity_id: "verify@test.com",
        entity_type: "email",
        code_provider: "unknown",
      })
    ).rejects.toThrow(
      "Unable to retrieve the verification provider with id: unknown"
    )

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining("AwilixResolutionError"),
      expect.any(Error)
    )
  })
})
