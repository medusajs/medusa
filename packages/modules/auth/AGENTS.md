# @medusajs/auth

Auth Module (`Modules.AUTH`). Manages auth identities, delegates authentication to Auth Module Providers (emailpass, Google, GitHub, OIDC, Medusa Cloud), and owns MFA (TOTP + recovery codes), verification tokens, and password reset tokens. It does not issue JWTs or sessions; the HTTP layer does that from the returned `authIdentity`.

## Using this package

- Registered by default via `defineConfig` as `@medusajs/medusa/auth` with the `emailpass` provider and `mfa.encryption_key` from `AUTH_MFA_ENCRYPTION_KEY`.
- Overriding the module replaces its default options entirely (last entry wins), so re-add `emailpass` if you still need it. Only the default `mfa` options (incl. `encryption_key` from `AUTH_MFA_ENCRYPTION_KEY`) are merged back in by `applyDefaultAuthMfaOptions`:

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/auth",
      dependencies: [Modules.CACHING, ContainerRegistrationKeys.LOGGER],
      options: {
        mfa: { encryption_key: process.env.AUTH_MFA_ENCRYPTION_KEY },
        providers: [
          { resolve: "@medusajs/medusa/auth-emailpass", id: "emailpass" },
          {
            resolve: "@medusajs/medusa/auth-google",
            id: "google",
            options: { /* provider options */ },
          },
        ],
      },
    },
  ],
})
```

- Options (`AuthModuleOptions`, `src/types/index.ts`):
  - `providers: { resolve, id, options? }[]`: the `id` is the provider name used in `/auth/{actor_type}/{id}` routes and in `ProviderIdentity.provider`.
  - `mfa`: `encryption_key`, `recovery_code_count`, `challenge_ttl_seconds`, `challenge_max_attempts`, `identity_max_failed_attempts`, `identity_failed_attempts_ttl_seconds`, `disable_policy` (`"session"` default, or `"challenge"`), `providers` (extra or overridden MFA providers; `totp` options: `issuer`, `digits`, `period`, `window`).
  - `verification.providers`: extra verification providers; built-in `token` accepts `ttl_seconds` (default 900).
  - `cloud`: private; injected by `defineConfig` for Medusa Cloud.
- Custom providers extend `AbstractAuthModuleProvider` from `@medusajs/framework/utils`.
- Resolve: `container.resolve(Modules.AUTH)` (`IAuthModuleService`).

### Data models (`src/models`)

- `AuthIdentity` (`authid_`): `app_metadata` (holds actor links like `customer_id` / `user_id`); has many `ProviderIdentity`, `AuthMfaFactor`, `AuthMfaRecoveryCode`, `AuthVerification`, `AuthPasswordResetToken` (all cascade-deleted).
- `ProviderIdentity`: `entity_id`, `provider`, `user_metadata`, `provider_metadata`. Unique on (`entity_id`, `provider`).
- `AuthMfaFactor` (`authmfa_`): `provider`, `status`; at most one `pending`/`enabled` factor per identity + provider.
- `AuthMfaRecoveryCode` (`authmfarec_`), `AuthVerification` (`authver_`), `AuthPasswordResetToken` (`authprt_`, stores `token_hash`, `expires_at`).
- Only `AuthIdentity` and `ProviderIdentity` are exposed in the joiner config (queryable).

### Custom service methods (`src/services/auth-module.ts`)

- Provider flow: `register`, `authenticate`, `validateCallback`, `updateProvider`, `validateAuthIdentity`, `listAuthProviders`. These catch errors and return `{ success: false, error }` instead of throwing.
- `getCredentialsUpdatedAt(provider, providerIdentity)`: calls the provider's optional `getCredentialsUpdatedAt` and returns `null` when it isn't implemented or the provider isn't registered. The refresh and MFA challenge verify routes use it to reject tokens issued before a credentials update, and the framework's `authenticate` middleware uses it to reject sessions created before one.
- MFA: `startAuthMfa`, `verifyAuthMfa`, `createAuthMfaChallenge`, `verifyAuthMfaChallenge`, `disableAuthMfa`, `retrieveAuthMfa`, `listAuthMfa`, `generateAuthMfaRecoveryCodes`, `useAuthMfaRecoveryCode`.
- Verification: `requestAuthVerification` (requires `code_provider`), `confirmAuthVerification` (defaults to `"token"`).
- Password reset: `createPasswordResetToken`, `consumePasswordResetToken`.
- Generated CRUD for `AuthIdentity` / `ProviderIdentity` (e.g. `createAuthIdentities`, `updateProviderIdentities`).

### Events and links

- The module defines no event constants. `auth.password_reset` and `auth.verification_requested` (`AuthWorkflowEvents`) are emitted by core-flows workflows (`generate-reset-password-token.ts`, `request-verification.ts`). `auth.credentials_updated` (`AuthEvents.CREDENTIALS_UPDATED`) is emitted by the `POST /auth/:actor_type/:auth_provider/update` route after `updateProvider` succeeds.
- No module links in `link-modules`; actors are associated through `app_metadata.<actor_type>_id`.

### Docs

- https://docs.medusajs.com/resources/commerce-modules/auth.md
- https://docs.medusajs.com/resources/commerce-modules/auth/module-options.md
- https://docs.medusajs.com/resources/commerce-modules/auth/auth-providers.md
- https://docs.medusajs.com/resources/commerce-modules/auth/auth-identity-and-actor-types.md
- https://docs.medusajs.com/resources/commerce-modules/auth/mfa.md
- https://docs.medusajs.com/resources/commerce-modules/auth/email-verification.md

## Architecture

- `src/loaders/providers.ts` registers, in order: built-in MFA providers `totp` and `recovery_code` (`mfa_<id>`), custom `mfa.providers`, built-in `token` verification provider and custom `verification.providers` (`verif_<id>`), the `cloud` provider (only if `cloud` options validate and `disabled` is falsy), then `providers` (`au_<id>`).
- `AuthProviderService`, `AuthMfaProviderService`, `AuthVerificationProviderService` resolve providers by those prefixes.
- Providers receive an `AuthIdentityProviderService` (`getAuthIdentityProviderService(provider)`) with `retrieve`, `create`, `update`, `setState`, `getState`.
- The token returned with a login's MFA challenge carries `mfa_challenge_id`, and `POST /auth/mfa/challenges/:id/verify` only accepts that token (or a session created from it).
- `applyMfaRequirement_`: after a successful `register`/`authenticate`/`validateCallback`, if the identity has an enabled, verifiable factor, the response gets an `mfaChallenge` instead of being final.

## Development

```bash
yarn build
yarn test                  # src/**/__tests__ (loaders, mfa, totp, verification-token utils)
yarn test:integration      # integration-tests/__tests__/auth-module-service/*.spec.ts (Postgres)
yarn test:integration -t "<test name>"
yarn migration:create      # after any change to src/models; never hand-write migrations
```

- Fixture provider: `integration-tests/__fixtures__/providers/default-provider.ts`.

## Gotchas

- MFA challenges and OAuth state live in the Caching Module (`Modules.CACHING`), not the DB: challenge key `auth:mfa:challenge:<id>`; state defaults to a 1200s TTL and is deleted on first read (single-use). Without a caching dependency these paths throw `INVALID_ARGUMENT`.
- Every MFA code check (`verifyAuthMfaChallenge`, and `disableAuthMfa` / `generateAuthMfaRecoveryCodes` when they check a code) runs under a Locking Module lock (`Modules.LOCKING`) keyed on `auth:mfa:identity:<auth_identity_id>`, so concurrent requests can't share an attempt, and counts failures per identity in the cache (`auth:mfa:failed_attempts:<auth_identity_id>`) on top of each challenge's `attempts`. Past `identity_max_failed_attempts`, checks throw "Too many failed MFA attempts. Try again later." until the count expires. Without cache and locking dependencies these paths throw `INVALID_ARGUMENT`.
- `generateAuthMfaRecoveryCodes` with `method` and `code` throws "Invalid MFA verification code" unless the code is valid; without them it doesn't check. `POST /auth/mfa/recovery-codes` always passes them, and `POST /auth/mfa/factors/:id/verify` returns the first set when it enables a factor.
- A TOTP code is accepted once: the matched time step is stored as `provider_metadata.last_used_time_step` on the factor, and codes from that step or earlier are rejected. Tests that enroll and then verify a challenge need codes from different time steps.
- Password reset tokens and verification codes are single-use under concurrency: `consumePasswordResetToken` only succeeds for the request whose delete removed the token row, and the `token` verification provider locks the `auth_verification` row (`SELECT ... FOR UPDATE`) before checking `verified_at`, so its `confirm` must run inside a transaction (`confirmAuthVerification` opens one).
- TOTP secrets are encrypted with `mfa.encryption_key`; missing it throws "MFA encryption key is required to use MFA methods" on enroll/verify.
- Recovery codes are hashed with the ESM-only `scrypt-kdf`, loaded with `import()` in `src/utils/mfa.ts`. Jest suites that generate or use recovery codes need `NODE_OPTIONS=--experimental-vm-modules` and the `@medusajs/test-utils` preset.
- Custom MFA/verification providers without `resolve` are rejected unless their `id` is a built-in (`totp` / `token`), which only overrides options.
- MFA and verification providers must have a static `identifier` (loader throws otherwise); auth providers are keyed by config `id` instead.
- `retrieve`/`update` in the identity provider service throw `INVALID_DATA` if more than one `AuthIdentity` matches the `entity_id` + provider.
