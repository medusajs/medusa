import {
  ApiKeyDTO,
  IApiKeyModuleService,
  IAuthModuleService,
  Logger,
} from "@medusajs/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/utils"
import { createPublicKey, KeyObject } from "crypto"
import { NextFunction, RequestHandler } from "express"
import type {
  JwtPayload,
  Secret,
  SignOptions,
  VerifyOptions,
} from "jsonwebtoken"
import { verify } from "jsonwebtoken"
import { ConfigModule } from "../../config"
import { isTokenIssuedBeforeCredentialsUpdate } from "../utils/is-token-issued-before-credentials-update"
import {
  AuthContext,
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "../types"

const SESSION_AUTH = "session"
const BEARER_AUTH = "bearer"
const API_KEY_AUTH = "api-key"

// This is the only hard-coded actor type, as API keys have special handling for now. We could also generalize API keys to carry the actor type with them.
const ADMIN_ACTOR_TYPE = "user"

export type AuthType =
  typeof SESSION_AUTH | typeof BEARER_AUTH | typeof API_KEY_AUTH

type MedusaSession = {
  auth_context: AuthContext
}

const getOwn = <T extends object, K extends keyof T>(
  obj: T,
  key: K
): T[K] | undefined => {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined
}

export const authenticate = (
  actorType: string | string[],
  authType: AuthType | AuthType[],
  options: {
    allowUnauthenticated?: boolean
    allowUnregistered?: boolean
    requireMfa?: boolean | { maxAgeSeconds: number }
  } = {}
): RequestHandler => {
  const authenticateMiddleware = async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: NextFunction
  ): Promise<void> => {
    const authTypes = Array.isArray(authType) ? authType : [authType]
    const actorTypes = Array.isArray(actorType) ? actorType : [actorType]
    const req_ = req as AuthenticatedMedusaRequest
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

    const allowUnauthenticated = getOwn(options, "allowUnauthenticated")
    const allowUnregistered = getOwn(options, "allowUnregistered")
    const requireMfaOption = getOwn(options, "requireMfa")

    // We only allow authenticating using a secret API key on the admin
    const isExclusivelyUser =
      actorTypes.length === 1 && actorTypes[0] === ADMIN_ACTOR_TYPE

    if (authTypes.includes(API_KEY_AUTH) && isExclusivelyUser) {
      const apiKey = await getApiKeyInfo(req)
      if (apiKey) {
        req_.auth_context = {
          actor_id: apiKey.id,
          actor_type: "api-key",
          auth_identity_id: "",
          app_metadata: {},
          user_metadata: {},
        }

        return next()
      }
    }

    // We try to extract the auth context either from the session or from a JWT token
    let authContext: AuthContext | null = getAuthContextFromSession(
      req.session,
      authTypes,
      actorTypes
    )

    if (authContext && (await isSessionRevoked(req, authContext))) {
      delete req.session.auth_context
      authContext = null
    }

    if (!authContext) {
      const {
        projectConfig: { http },
      } = req.scope.resolve<ConfigModule>(
        ContainerRegistrationKeys.CONFIG_MODULE
      )

      authContext = getAuthContextFromJwtToken(
        req.headers.authorization,
        http.jwtSecret!,
        authTypes,
        actorTypes,
        http.jwtPublicKey,
        http.jwtVerifyOptions ?? http.jwtOptions,
        logger
      )
    }

    const requireMfa = requireMfaOption ?? !allowUnauthenticated

    // The claim is frozen when the token or session is issued, so one issued
    // before MFA was enabled must be checked against the database.
    if (
      requireMfa &&
      authContext?.auth_identity_id &&
      !authContext.mfa_enabled &&
      (await hasEnabledMfa(req, authContext.auth_identity_id))
    ) {
      authContext = { ...authContext, mfa_enabled: true }
    }

    if (requireMfa && authContext?.mfa_enabled) {
      const mfaError = getMfaRequirementError(authContext, requireMfa)

      if (mfaError) {
        res.status(401).json({ message: mfaError })
        return
      }
    }

    // If the entity is authenticated, and it is a registered actor we can continue
    if (authContext?.actor_id) {
      req_.auth_context = authContext
      return next()
    }

    // If the entity is authenticated, but there is no registered actor yet, we can continue (eg. in the case of a user invite) if allow unregistered is set
    // We also don't want to allow creating eg. a customer with a token created for a `user` provider.
    if (
      authContext?.auth_identity_id &&
      allowUnregistered &&
      isActorTypePermitted(actorTypes, authContext.actor_type)
    ) {
      req_.auth_context = authContext
      return next()
    }

    // If we allow unauthenticated requests (i.e public endpoints), just continue
    if (allowUnauthenticated) {
      return next()
    }

    // A common mistake is sending a secret API key as a Bearer token. Secret API
    // keys are only accepted using HTTP Basic auth, so we return a helpful hint
    // instead of a generic "Unauthorized" message when we detect this case.
    if (
      authTypes.includes(API_KEY_AUTH) &&
      isExclusivelyUser &&
      isBearerSecretApiKey(req.headers.authorization)
    ) {
      res.status(401).json({
        message:
          "A secret API key was passed as a Bearer token. Secret API keys must be sent using HTTP Basic authentication instead (Authorization: Basic <secret-api-key>).",
      })
      return
    }

    res.status(401).json({ message: "Unauthorized" })
  }

  return authenticateMiddleware as unknown as RequestHandler
}

const getMfaRequirementError = (
  authContext: AuthContext,
  requireMfa: boolean | { maxAgeSeconds: number }
): string | undefined => {
  const completedAt = authContext.mfa_challenge_completed_at

  if (!completedAt) {
    return "MFA verification is required to complete this request"
  }

  const maxAgeSeconds =
    typeof requireMfa === "object" ? requireMfa.maxAgeSeconds : undefined

  if (!maxAgeSeconds) {
    return
  }

  const completedAtMs = new Date(completedAt).getTime()

  if (
    Number.isNaN(completedAtMs) ||
    Date.now() - completedAtMs > maxAgeSeconds * 1000
  ) {
    return "MFA was verified too long ago to complete this request"
  }

  return
}

const getApiKeyInfo = async (req: MedusaRequest): Promise<ApiKeyDTO | null> => {
  const authHeader = req.headers.authorization
  if (!authHeader) {
    return null
  }

  const [tokenType, token] = authHeader.split(" ")
  if (tokenType.toLowerCase() !== "basic" || !token) {
    return null
  }

  // The token could have been base64 encoded, we want to decode it first.
  let normalizedToken = token
  if (!token.startsWith("sk_")) {
    normalizedToken = Buffer.from(token, "base64").toString("utf-8")
  }

  // Basic auth is defined as a username:password set, and since the token is set to the username we need to trim the colon
  if (normalizedToken.endsWith(":")) {
    normalizedToken = normalizedToken.slice(0, -1)
  }

  // Secret tokens start with 'sk_', and if it doesn't it could be a user JWT or a malformed token
  if (!normalizedToken.startsWith("sk_")) {
    return null
  }

  const apiKeyModule = req.scope.resolve(
    Modules.API_KEY
  ) as IApiKeyModuleService
  try {
    const apiKey = await apiKeyModule.authenticate(normalizedToken)
    if (!apiKey) {
      return null
    }

    return apiKey
  } catch (error) {
    console.error(error)
    return null
  }
}

const isBearerSecretApiKey = (authHeader: string | undefined): boolean => {
  if (!authHeader) {
    return false
  }

  const [tokenType, token] = authHeader.split(" ")
  return tokenType?.toLowerCase() === BEARER_AUTH && !!token?.startsWith("sk_")
}

const getAuthContextFromSession = (
  session: Partial<MedusaSession> = {},
  authTypes: AuthType[],
  actorTypes: string[]
): AuthContext | null => {
  if (!authTypes.includes(SESSION_AUTH)) {
    return null
  }

  if (
    session.auth_context &&
    isActorTypePermitted(actorTypes, session.auth_context?.actor_type)
  ) {
    return session.auth_context
  }

  return null
}

const hasEnabledMfa = async (
  req: MedusaRequest,
  authIdentityId: string
): Promise<boolean> => {
  const authService = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
  const [enabledFactor] = await authService.listAuthMfa(
    { auth_identity_id: authIdentityId, status: "enabled" },
    { select: ["id"], take: 1 }
  )

  return !!enabledFactor
}

const isSessionRevoked = async (
  req: MedusaRequest,
  authContext: AuthContext
): Promise<boolean> => {
  const { actor_id, actor_type, auth_identity_id, auth_provider } = authContext

  if (!auth_identity_id) {
    return false
  }

  const authService = req.scope.resolve<IAuthModuleService>(Modules.AUTH)
  const [authIdentity] = await authService.listAuthIdentities(
    { id: [auth_identity_id] },
    { relations: ["provider_identities"], take: 1 }
  )

  if (!authIdentity) {
    return true
  }

  // The auth identity is kept when only one of its actors is deleted
  if (
    actor_id &&
    authIdentity.app_metadata?.[`${actor_type}_id`] !== actor_id
  ) {
    return true
  }

  return await isTokenIssuedBeforeCredentialsUpdate(authService, {
    authContext,
    authProvider: auth_provider,
    providerIdentity: authIdentity.provider_identities?.find(
      (identity) => identity.provider === auth_provider
    ),
  })
}

export const getAuthContextFromJwtToken = (
  authHeader: string | undefined,
  jwtSecret: Secret,
  authTypes: AuthType[],
  actorTypes: string[],
  jwtPublicKey?: Secret,
  jwtOptions?: VerifyOptions | SignOptions,
  logger?: Logger
): AuthContext | null => {
  if (!authTypes.includes(BEARER_AUTH)) {
    return null
  }

  if (!authHeader) {
    return null
  }

  const re = /(\S+)\s+(\S+)/
  const matches = authHeader.match(re)

  // TODO: figure out how to obtain token (and store correct data in token)
  if (matches) {
    const tokenType = matches[1]
    const token = matches[2]
    if (tokenType.toLowerCase() === BEARER_AUTH) {
      // get config jwt secret
      // verify token and set authUser
      try {
        const options = { ...jwtOptions } as VerifyOptions & SignOptions

        if (!options.algorithms && options.algorithm) {
          options.algorithms = [options.algorithm]
          delete options.algorithm
        }

        // Defense-in-depth against prototype pollution: `jsonwebtoken` reads
        // these flags off the options prototype chain, so ensure they are set
        // as own properties (defaulting to the safe value) unless explicitly
        // configured. Otherwise a polluted `Object.prototype.ignoreExpiration`
        // could silently disable expiry verification for the whole process.
        if (
          !Object.prototype.hasOwnProperty.call(options, "ignoreExpiration")
        ) {
          options.ignoreExpiration = false
        }
        if (!Object.prototype.hasOwnProperty.call(options, "ignoreNotBefore")) {
          options.ignoreNotBefore = false
        }

        // A KeyObject keeps jsonwebtoken from using a public key it can't
        // parse as an HMAC secret, which would accept HS256 tokens signed with it
        const verified = verify(
          token,
          jwtPublicKey ? toPublicKeyObject(jwtPublicKey) : jwtSecret!,
          options
        ) as JwtPayload
        if (isActorTypePermitted(actorTypes, verified.actor_type)) {
          return verified as AuthContext
        }
      } catch (err) {
        if (logger) {
          logger.debug(`Failed to verify JWT token: ${err}`)
        }
        return null
      }
    }
  }

  return null
}

const toPublicKeyObject = (key: Secret): KeyObject => {
  if (key instanceof KeyObject) {
    return key
  }

  return createPublicKey(key as Parameters<typeof createPublicKey>[0])
}

const isActorTypePermitted = (
  actorTypes: string | string[],
  currentActorType: string
) => {
  return actorTypes.includes("*") || actorTypes.includes(currentActorType)
}
