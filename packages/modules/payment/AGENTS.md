# @medusajs/payment

Payment Module (`Modules.PAYMENT`): payment collections, sessions, payments, captures and refunds, with the provider-specific work delegated to payment providers (Stripe and Adyen live in `packages/modules/providers/payment-stripe` and `payment-adyen`).

## Using this package

- Registered by default as `@medusajs/medusa/payment`; it always registers the system provider (`pp_system_default`, no external calls).
- Options (`PaymentModuleOptions` in `src/types/index.ts`): `providers[]` of `{ resolve, id, options? }`. `packages/core/types/src/payment/service.ts` also types `webhook_delay` and `webhook_retries`. A private `cloud` object (`api_key`, `endpoint`, `webhook_secret`, `payment_accounts`, `environment_handle`) is injected by `defineConfig` on Medusa Cloud.

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/payment-stripe",
            id: "stripe",
            options: { apiKey: process.env.STRIPE_API_KEY },
          },
        ],
      },
    },
  ],
})
```

- Provider IDs stored and used as `provider_id` are `pp_<identifier>_<id>` (e.g. `pp_stripe_stripe`). A provider class without a static `identifier` throws on registration.
- Resolve: `container.resolve(Modules.PAYMENT)` (`IPaymentModuleService`). Checkout and order payment flows should use `@medusajs/core-flows` workflows (`createPaymentSessionsWorkflow`, `capturePaymentWorkflow`, `refundPaymentWorkflow`, `processPaymentWorkflow`).

**Data models** (`src/models`): `PaymentCollection` (`pay_col_`, `amount`, `authorized_amount`, `captured_amount`, `refunded_amount`, `status`, many-to-many `payment_providers`) -> `PaymentSession` (`payses_`, `status`, `data`, `context`, `authorized_at`) -> `Payment` (`pay_`, `captured_at`, `canceled_at`) -> `Capture` (`capt_`) / `Refund` (`ref_`, `status`, `idempotency_key`, optional `RefundReason`). `AccountHolder` (`acchld_`, unique per `provider_id` + `external_id`) stores a customer's account at a provider. `PaymentProvider` (`id`, `is_enabled`). `PaymentMethod` is not a table: `listPaymentMethods` / `createPaymentMethods` proxy to the provider.

**Custom service methods** (`src/services/payment-module.ts`): `createPaymentSession`, `updatePaymentSession`, `deletePaymentSession`, `authorizePaymentSession`, `capturePayment`, `refundPayment`, `cancelPayment`, `updatePayment`, `completePaymentCollections`, `create/update/deleteAccountHolder`, `list[AndCount]PaymentMethods`, `createPaymentMethods`, `deletePaymentMethods`, `list[AndCount]PaymentProviders`, `getWebhookActionAndData`.

**Events**: `PaymentEvents.CAPTURED` (`payment.captured`) and `PaymentEvents.REFUNDED` (`payment.refunded`) are emitted by core-flows; `POST /hooks/payment/:provider` (`packages/medusa/src/api/hooks/payment/[provider]/route.ts`) emits `payment.webhook_received` (5s delay, 3 attempts by default, `removeOnFail: true` so the Redis event bus doesn't keep failed unverified requests), handled through `getWebhookActionAndData` + `processPaymentWorkflow`. When that handling throws, the subscriber emits `PaymentEvents.WEBHOOK_FAILED` (`payment.webhook_failed`, payload `{ provider, payload, error: { name, message, type, code } }`) once per failed attempt, then rethrows so the retry still happens.

**Module links** (in `packages/modules/link-modules`): `cart_payment_collection`, `order_payment_collection` (deleting the order cascades to the collection), `region_payment_provider`, `customer_account_holder`. `order_claim_payment_collection` / `order_exchange_payment_collection` definitions exist but are not exported, so they are not loaded.

Docs: https://docs.medusajs.com/resources/commerce-modules/payment.md, https://docs.medusajs.com/resources/commerce-modules/payment/module-options.md, https://docs.medusajs.com/resources/commerce-modules/payment/payment-flow.md, https://docs.medusajs.com/resources/commerce-modules/payment/payment-session.md, https://docs.medusajs.com/resources/commerce-modules/payment/payment-provider.md, https://docs.medusajs.com/resources/commerce-modules/payment/webhook-events.md, https://docs.medusajs.com/resources/commerce-modules/payment/account-holder.md

## Architecture

- `src/loaders/providers.ts`: registers the system provider (`id: "default"`), one Medusa Payments provider (`src/providers/payment-medusa`) per `cloud.payment_accounts` entry when `cloud.endpoint` is set with either `api_key`, `webhook_secret` and `environment_handle`, or no `api_key` (it then sends a Medusa OIDC token from `@medusajs/oidc`, which names the environment, and can't take webhooks without `webhook_secret`), then configured providers as `pp_<identifier>_<id>`; upserts all registered IDs into `payment_provider` with `is_enabled: true` and sets `is_enabled: false` on rows no longer registered (never deleted).
- `src/services/payment-provider.ts` resolves `pp_*` from the container and calls the `AbstractPaymentProvider` methods.

## Development

```bash
cd packages/modules/payment
yarn build
yarn test
yarn test:integration          # needs Postgres
../../../node_modules/.bin/jest integration-tests/__tests__/services/payment-module/index.spec.ts -t "refund"
yarn migration:create          # after any change in src/models
```

- Integration tests: `integration-tests/__tests__/services/payment-module/` (`index.spec.ts`, `medusa-payments.ts`) and `integration-tests/__tests__/loaders/providers.spec.ts`.

## Gotchas

- `createPaymentSession` creates the row with empty `data` (the caller's `data` is only stored once the provider responds, so a concurrent authorization can't use it), then calls the provider with `session_id` in `data` and `idempotency_key` = session ID; on failure it deletes the provider session and the row.
- `authorizePaymentSession` is idempotent (returns the existing payment if `authorized_at` is set); returns `null` for `pending` authorization; throws `NOT_ALLOWED` for other non-authorized statuses; a provider `captured` status creates the payment and captures it immediately.
- `capturePayment` / `refundPayment` lock the payment row (`FOR UPDATE`) and throw `UNEXPECTED_STATE` if not run inside a transaction. Amounts must be > 0; refunds cannot exceed captured minus refunded (within currency epsilon); capture of a canceled payment throws.
- Refund `idempotency_key`: same key + same amount replays a succeeded refund (without calling the provider, but recomputing the collection totals) or retries a failed one, different amount throws, a recent `pending` one throws `CONFLICT` (a stale pending one is retried). Failed provider refunds are marked `failed`, soft-deleted, and the collection totals are recomputed.
- Providers removed from config (or whose `id` option is renamed) keep their `payment_provider` row with `is_enabled: false`, so `listPaymentProviders({ is_enabled: true })` no longer returns them.
- `getWebhookActionAndData` prefixes `pp_` to `provider` if missing.
- `updatePaymentSession` passes the caller's `data` to the provider's `updatePayment` and deep-merges the returned data into the stored `data`, so providers can only clear keys by setting them to `null`.
- `POST /store/payment-collections/:id/payment-sessions/:session_id` merges storefront input into `data.client` only. Providers must treat `data.client` as untrusted and keep amounts and references outside it.
