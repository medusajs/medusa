import { ContainerRegistrationKeys, Modules } from "@medusajs/utils"
import { generateKeyPairSync } from "crypto"
import { NextFunction } from "express"
import { sign } from "jsonwebtoken"
import {
  authenticate,
  AuthType,
  getAuthContextFromJwtToken,
} from "../authenticate-middleware"
import { MedusaRequest, MedusaResponse } from "../../types"

type ResolveOverrides = {
  jwtSecret?: string
  apiKeyModule?: { authenticate: jest.Mock }
  authModule?: {
    listAuthMfa: jest.Mock
    listAuthIdentities?: jest.Mock
    getCredentialsUpdatedAt?: jest.Mock
  }
}

const createRequest = (
  {
    authorization,
    session,
  }: {
    authorization?: string
    session?: MedusaRequest["session"]
  },
  overrides: ResolveOverrides = {}
): MedusaRequest => {
  const resolve = jest.fn((key: string) => {
    if (key === ContainerRegistrationKeys.CONFIG_MODULE) {
      return {
        projectConfig: {
          http: { jwtSecret: overrides.jwtSecret ?? "test-secret" },
        },
      }
    }

    if (key === Modules.API_KEY) {
      return (
        overrides.apiKeyModule ?? {
          authenticate: jest.fn().mockResolvedValue(null),
        }
      )
    }

    if (key === Modules.AUTH) {
      return (
        overrides.authModule ?? {
          listAuthMfa: jest.fn().mockResolvedValue([]),
        }
      )
    }

    return undefined
  })

  return {
    headers: { authorization },
    session,
    scope: { resolve },
  } as unknown as MedusaRequest
}

const createResponse = () => {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnThis()
  return { status, json } as unknown as MedusaResponse & {
    status: jest.Mock
    json: jest.Mock
  }
}

const createBearer = (payload: Record<string, unknown>) =>
  `Bearer ${sign(
    {
      actor_id: "user_1",
      actor_type: "user",
      auth_identity_id: "authid_1",
      app_metadata: {},
      user_metadata: {},
      ...payload,
    },
    "test-secret"
  )}`

describe("authenticate middleware", () => {
  afterEach(() => {
    jest.clearAllMocks()
  })

  describe("requireMfa", () => {
    it("rejects a token that has not completed the MFA challenge", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: null,
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], { requireMfa: true })(
        req,
        res,
        next
      )

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
      expect((res.json as jest.Mock).mock.calls[0][0].message).toContain(
        "MFA verification is required"
      )
    })

    it("allows a token that has completed the MFA challenge", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: new Date().toISOString(),
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], { requireMfa: true })(
        req,
        res,
        next
      )

      expect(next).toHaveBeenCalled()
    })

    it("ignores the requirement when the identity does not have MFA enabled", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: false,
          mfa_challenge_completed_at: null,
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], { requireMfa: true })(
        req,
        res,
        next
      )

      expect(next).toHaveBeenCalled()
    })

    it("rejects a token issued before MFA was enabled", async () => {
      const authModule = {
        listAuthMfa: jest.fn().mockResolvedValue([{ id: "authmfa_1" }]),
      }
      const req = createRequest(
        {
          authorization: createBearer({
            mfa_enabled: false,
            mfa_challenge_completed_at: null,
          }),
        },
        { authModule }
      )
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"])(req, res, next)

      expect(authModule.listAuthMfa).toHaveBeenCalledWith(
        { auth_identity_id: "authid_1", status: "enabled" },
        { select: ["id"], take: 1 }
      )
      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
    })

    it("rejects a session issued before MFA was enabled", async () => {
      const authModule = {
        listAuthMfa: jest.fn().mockResolvedValue([{ id: "authmfa_1" }]),
        listAuthIdentities: jest
          .fn()
          .mockResolvedValue([
            { id: "authid_1", app_metadata: { user_id: "user_1" } },
          ]),
      }
      const req = createRequest(
        {
          session: {
            auth_context: {
              actor_id: "user_1",
              actor_type: "user",
              auth_identity_id: "authid_1",
              app_metadata: {},
              user_metadata: {},
              mfa_enabled: false,
            },
          } as unknown as MedusaRequest["session"],
        },
        { authModule }
      )
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["session"])(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
    })

    it("does not look up MFA when the route doesn't require it", async () => {
      const authModule = {
        listAuthMfa: jest.fn().mockResolvedValue([{ id: "authmfa_1" }]),
      }
      const req = createRequest(
        { authorization: createBearer({ mfa_enabled: false }) },
        { authModule }
      )
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], { requireMfa: false })(
        req,
        res,
        next
      )

      expect(authModule.listAuthMfa).not.toHaveBeenCalled()
      expect(next).toHaveBeenCalled()
    })

    it("is required by default", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: null,
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"])(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
    })

    it("can be opted out of", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: null,
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], { requireMfa: false })(
        req,
        res,
        next
      )

      expect(next).toHaveBeenCalled()
    })

    it("is not required by default on a route that allows unauthenticated requests", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: null,
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], { allowUnauthenticated: true })(
        req,
        res,
        next
      )

      expect(next).toHaveBeenCalled()
      expect(res.status).not.toHaveBeenCalled()
    })

    it("can still be required explicitly on a route that allows unauthenticated requests", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: null,
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], {
        allowUnauthenticated: true,
        requireMfa: true,
      })(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
    })

    it("ignores a token that never carried the MFA claims", async () => {
      const req = createRequest({ authorization: createBearer({}) })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"])(req, res, next)

      expect(next).toHaveBeenCalled()
      expect(res.status).not.toHaveBeenCalled()
    })

    it("rejects a completion that is older than the allowed age", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: new Date(
            Date.now() - 10 * 60 * 1000
          ).toISOString(),
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], {
        requireMfa: { maxAgeSeconds: 300 },
      })(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
      expect((res.json as jest.Mock).mock.calls[0][0].message).toContain(
        "MFA was verified too long ago"
      )
    })

    it("allows a recent completion within the allowed age", async () => {
      const req = createRequest({
        authorization: createBearer({
          mfa_enabled: true,
          mfa_challenge_completed_at: new Date(
            Date.now() - 60 * 1000
          ).toISOString(),
        }),
      })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"], {
        requireMfa: { maxAgeSeconds: 300 },
      })(req, res, next)

      expect(next).toHaveBeenCalled()
    })
  })

  const authTypes: AuthType[] = ["session", "bearer", "api-key"]

  it("returns a helpful hint when a secret API key is passed as a Bearer token on an admin route", async () => {
    const req = createRequest({ authorization: "Bearer sk_test_123" })
    const res = createResponse()
    const next = jest.fn() as NextFunction

    await authenticate("user", authTypes)(req, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)
    expect((res.json as jest.Mock).mock.calls[0][0].message).toContain(
      "Secret API keys must be sent using HTTP Basic authentication"
    )
  })

  it("returns a generic Unauthorized message when a non-secret Bearer token fails", async () => {
    const req = createRequest({ authorization: "Bearer not.a.jwt" })
    const res = createResponse()
    const next = jest.fn() as NextFunction

    await authenticate("user", authTypes)(req, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({ message: "Unauthorized" })
  })

  it("does not return the secret API key hint when the route does not accept API key auth", async () => {
    const req = createRequest({ authorization: "Bearer sk_test_123" })
    const res = createResponse()
    const next = jest.fn() as NextFunction

    await authenticate("user", ["bearer"])(req, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.json).toHaveBeenCalledWith({ message: "Unauthorized" })
  })

  it("does not return the secret API key hint when the route is not exclusively for the admin user", async () => {
    const req = createRequest({ authorization: "Bearer sk_test_123" })
    const res = createResponse()
    const next = jest.fn() as NextFunction

    await authenticate(["user", "customer"], authTypes)(req, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.json).toHaveBeenCalledWith({ message: "Unauthorized" })
  })

  it("authenticates a secret API key passed with HTTP Basic auth", async () => {
    const apiKeyModule = {
      authenticate: jest.fn().mockResolvedValue({ id: "apk_1" }),
    }
    const req = createRequest(
      { authorization: "Basic sk_test_123" },
      { apiKeyModule }
    )
    const res = createResponse()
    const next = jest.fn() as NextFunction

    await authenticate("user", authTypes)(req, res, next)

    expect(apiKeyModule.authenticate).toHaveBeenCalledWith("sk_test_123")
    expect(next).toHaveBeenCalledTimes(1)
    expect(res.status).not.toHaveBeenCalled()
    expect((req as any).auth_context).toEqual(
      expect.objectContaining({ actor_id: "apk_1", actor_type: "api-key" })
    )
  })

  describe("revoked session", () => {
    const issuedAt = Math.floor(Date.now() / 1000)

    const createSession = () =>
      ({
        auth_context: {
          actor_id: "user_1",
          actor_type: "user",
          auth_identity_id: "authid_1",
          auth_provider: "emailpass",
          app_metadata: {},
          user_metadata: {},
          iat: issuedAt,
        },
      }) as unknown as MedusaRequest["session"]

    const authIdentity = {
      id: "authid_1",
      app_metadata: { user_id: "user_1" } as Record<string, unknown>,
      provider_identities: [{ id: "provid_1", provider: "emailpass" }],
    }

    const createAuthModule = (
      credentialsUpdatedAt: Date | null,
      authIdentities = [authIdentity]
    ) => ({
      listAuthMfa: jest.fn().mockResolvedValue([]),
      listAuthIdentities: jest.fn().mockResolvedValue(authIdentities),
      getCredentialsUpdatedAt: jest
        .fn()
        .mockResolvedValue(credentialsUpdatedAt),
    })

    it("rejects a session issued before the credentials were updated and removes its auth context", async () => {
      const session = createSession()
      const authModule = createAuthModule(new Date((issuedAt + 10) * 1000))
      const req = createRequest({ session }, { authModule })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["session", "bearer"])(req, res, next)

      expect(authModule.getCredentialsUpdatedAt).toHaveBeenCalledWith(
        "emailpass",
        authIdentity.provider_identities[0]
      )
      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
      expect(session.auth_context).toBeUndefined()
    })

    it("allows the session when the credentials were updated before it was issued", async () => {
      const session = createSession()
      const authModule = createAuthModule(new Date((issuedAt - 10) * 1000))
      const req = createRequest({ session }, { authModule })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["session"])(req, res, next)

      expect(next).toHaveBeenCalled()
      expect(session.auth_context).toBeDefined()
    })

    it("allows the session when the credentials were never updated", async () => {
      const session = createSession()
      const authModule = createAuthModule(null)
      const req = createRequest({ session }, { authModule })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["session"])(req, res, next)

      expect(next).toHaveBeenCalled()
    })

    it.each([
      ["the auth identity was deleted", []],
      [
        "the actor was removed from the auth identity",
        [
          {
            ...authIdentity,
            app_metadata: { user_id: null, customer_id: "cus_1" },
          },
        ],
      ],
    ])("rejects the session when %s", async (_, authIdentities) => {
      const session = createSession()
      const authModule = createAuthModule(null, authIdentities)
      const req = createRequest({ session }, { authModule })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["session"])(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
      expect(session.auth_context).toBeUndefined()
    })

    it("allows a session without an actor when unregistered actors are allowed", async () => {
      const session = createSession()
      session.auth_context.actor_id = ""
      const authModule = createAuthModule(null, [
        { ...authIdentity, app_metadata: {} },
      ])
      const req = createRequest({ session }, { authModule })
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["session"], { allowUnregistered: true })(
        req,
        res,
        next
      )

      expect(next).toHaveBeenCalled()
    })
  })

  describe("getAuthContextFromJwtToken with a public key", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    })
    const escapedPublicKey = publicKey.replace(/\n/g, "\\n")
    const payload = {
      actor_id: "user_forged",
      actor_type: "user",
      auth_identity_id: "authid_1",
    }

    it("rejects an HS256 token signed with a public key that can't be parsed", () => {
      const forged = sign(payload, escapedPublicKey, { algorithm: "HS256" })

      const authContext = getAuthContextFromJwtToken(
        `Bearer ${forged}`,
        "test-secret",
        ["bearer"],
        ["user"],
        escapedPublicKey,
        {}
      )

      expect(authContext).toBeNull()
    })

    it("rejects an HS256 token signed with the public key", () => {
      const forged = sign(payload, publicKey, { algorithm: "HS256" })

      const authContext = getAuthContextFromJwtToken(
        `Bearer ${forged}`,
        "test-secret",
        ["bearer"],
        ["user"],
        publicKey,
        {}
      )

      expect(authContext).toBeNull()
    })

    it("accepts an RS256 token signed with the private key", () => {
      const token = sign(payload, privateKey, { algorithm: "RS256" })

      const authContext = getAuthContextFromJwtToken(
        `Bearer ${token}`,
        "test-secret",
        ["bearer"],
        ["user"],
        publicKey,
        {}
      )

      expect(authContext).toEqual(
        expect.objectContaining({ actor_id: "user_forged" })
      )
    })
  })

  describe("prototype pollution", () => {
    afterEach(() => {
      delete (Object.prototype as any).allowUnauthenticated
    })

    it("does not treat a polluted prototype flag as an allow-unauthenticated option", async () => {
      ;(Object.prototype as any).allowUnauthenticated = true

      const req = createRequest({})
      const res = createResponse()
      const next = jest.fn() as NextFunction

      await authenticate("user", ["bearer"])(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(401)
    })
  })
})
