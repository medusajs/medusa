# @medusajs/core-flows

Library of Medusa's prebuilt workflows and steps (cart, order, product, payment, fulfillment, etc.). The Medusa API routes are thin wrappers around these workflows, and apps reuse them to perform the same business logic with the same side effects (links, events, inventory, locks).

## Using this package

- Import from `@medusajs/medusa/core-flows` in apps and plugins (re-export of this package). Inside the monorepo, `packages/medusa` imports `@medusajs/core-flows` directly.
- `@medusajs/core-flows/defaults` exports only the `defaults` domain (`createDefaultsWorkflow`), without evaluating every other workflow; the Medusa boot sequence uses it when a build manifest is set.
- Every workflow and step has an exported ID constant next to it: `createProductsWorkflow` / `createProductsWorkflowId`, `createProductsStep` / `createProductsStepId`.
- Find the right workflow: read the matching API route in `packages/medusa/src/api/{admin,store}/...` to see which workflow it runs, or browse https://docs.medusajs.com/resources/medusa-workflows-reference.md (generated from the TSDoc in this package).

```ts
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"

const { result } = await createProductsWorkflow(req.scope).run({
  input: {
    products: [{ title: "Shirt", options: [{ title: "Size", values: ["S"] }] }],
    additional_data: { erp_id: "123" },
  },
})
```

- Inside a custom workflow, call a prebuilt workflow with `.runAsStep({ input })`, and reuse prebuilt steps directly (e.g. `useQueryGraphStep`, `createRemoteLinkStep`, `emitEventStep`, `acquireLockStep`/`releaseLockStep`).
- `useQueryGraphStep` has the fixed step name `use-query-graph-step`; call `.config({ name: "..." })` when using it more than once in a workflow.

### Extending via hooks

- Workflows expose hooks through `createHook` and list them in `@property hooks.<name>` TSDoc. Consume them in `src/workflows/hooks/*.ts`:

```ts
import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import { StepResponse } from "@medusajs/framework/workflows-sdk"

createProductsWorkflow.hooks.productsCreated(
  async ({ products, additional_data }, { container }) => {
    return new StepResponse(
      undefined,
      products.map((p) => p.id)
    )
  },
  async (productIds, { container }) => {}
)
```

- Hook inputs usually include `additional_data`, which API routes forward from the request body (see https://docs.medusajs.com/learn/fundamentals/api-routes/additional-data.md).
- One handler per hook per workflow. Docs: https://docs.medusajs.com/learn/fundamentals/workflows/workflow-hooks.md

## Architecture

- `src/<domain>/` per commerce domain (e.g. `cart`, `order`, `product`, `payment-collection`, `locking`, `common`, `defaults`), each with:
  - `steps/`: one step per file, mostly a single module-service call plus a compensation that undoes it.
  - `workflows/`: compositions of steps; `order/workflows/` has subfolders for order changes (`claim`, `exchange`, `order-edit`, `return`, `transfer`).
  - `utils/` (or `helpers/`): plain functions and field lists shared by the domain.
  - `index.ts` barrels re-exported by `src/index.ts`.
- `common/` holds cross-domain steps/workflows: `useQueryGraphStep`, `useRemoteQueryStep`, `emitEventStep`, `createRemoteLinkStep`, `dismissRemoteLinkStep`, `updateRemoteLinksStep`, `createEntitiesStep`, `deleteEntitiesStep`, and `createLinksWorkflow`/`updateLinksWorkflow`/`dismissLinksWorkflow`/`batchLinksWorkflow`.
- Cart and other concurrency-sensitive workflows wrap their body in `acquireLockStep({ key: input.cart_id, ... })` / `releaseLockStep` (from `locking/`).
- Order fulfillment creation, shipment, cancellation, and delivery, and return creation from the storefront (`createAndCompleteReturnOrderWorkflow`) share a lock keyed by the order ID, acquired before reading the order and released after the workflow's writes and hooks. They use the existing 2-second acquisition timeout and 10-second TTL. Callers composing them as subworkflows must hold the parent workflow's order lock.
- `createPaymentSessionsWorkflow`, `processPaymentWorkflow`, and `markPaymentCollectionAsPaid` hold a lock while they replace or authorize a payment collection's sessions. It's keyed by the ID of the cart linked to the payment collection, or by the payment collection's ID if it has no cart (e.g. an order's additional payment). Lock the same key in custom workflows that authorize sessions.
- `acceptInviteWorkflow` holds a lock keyed by a SHA-256 hash of the invite token (`accept-invite:<hash>`) from before validating the token until the invite is deleted, so concurrent requests can't redeem one invite more than once.
- Step convention (see `product/steps/create-products.ts`):

```ts
export const createProductsStepId = "create-products"
export const createProductsStep = createStep(
  createProductsStepId,
  async (data: ProductTypes.CreateProductDTO[], { container }) => {
    const service = container.resolve<IProductModuleService>(Modules.PRODUCT)
    const created = await service.createProducts(data)
    return new StepResponse(
      created,
      created.map((product) => product.id)
    )
  },
  async (createdIds, { container }) => {
    if (!createdIds?.length) {
      return
    }
    const service = container.resolve<IProductModuleService>(Modules.PRODUCT)
    await service.deleteProducts(createdIds)
  }
)
```

## Development

```bash
yarn workspace @medusajs/core-flows build
yarn workspace @medusajs/core-flows test
cd packages/core/core-flows && ../../../node_modules/.bin/jest src/cart/utils/__tests__/prepare-confirm-inventory-input.spec.ts
```

- Unit tests are sparse (`src/**/__tests__/`). Workflow behavior is covered by:
  - `integration-tests/http/__tests__/<domain>/` (through API routes), run with `yarn test:integration:http` from the root.
  - `integration-tests/modules/__tests__/<domain>/` (e.g. `order/workflows/`), run with `yarn test:integration:modules`.
- Import framework APIs from `@medusajs/framework/*` (`/workflows-sdk`, `/utils`, `/types`), as nearly all files do. `@medusajs/framework` is a peer dependency.
- New workflows/steps: export an `xWorkflowId`/`xStepId` constant, add TSDoc with `@example`, `@summary`, and `@property hooks.<name>` for each hook (the reference docs are generated from it; use the `writing-tsdocs` skill), and export from the domain `index.ts`.

## Gotchas

- Workflow IDs, step IDs, hook names, and hook input shapes are public API: apps consume hooks by name, run workflows by ID through the workflow engine (e.g. the store add-to-cart route calls `workflowEngine.run(addToCartWorkflowId, ...)`), and target steps by ID in `setStepSuccess`. Renaming or reshaping them is breaking.
- Steps must stay compensatable: return the data needed to undo the action as the second `StepResponse` argument and guard against `undefined` in the compensation.
- `emitEventStep` emits with the workflow's `eventGroupId`; its compensation clears those grouped events, so emit inside the workflow rather than calling the event bus directly.
- `createCartWorkflow` and `updateCartWorkflow` call `findOrCreateCustomerStep` with `hasAccount: false`: a cart email only resolves to a guest customer. A registered customer is set on a cart only through `customer_id` (the authenticated customer) or `transferCartCustomerWorkflow`.
- Taxes are only calculated when the cart's shipping address has a `country_code`. `completeCartWorkflow` throws if the region has `automatic_taxes` enabled and at least one country, and the cart has taxable items or shipping methods and a shipping address without a country. `updateCartWorkflow` sets the region's country on a shipping address sent without a `country_code` when the region has a single country.
- `createCartWorkflow`, `updateCartWorkflow` and `completeCartWorkflow` (`validateCartShippingCountryStep`) throw when the shipping address's `country_code` isn't one of the region's countries, ignoring case, so carts priced in one region can't ship to another. Regions with no countries skip the check.
- `createCartWorkflow` and `updateCartWorkflow` copy a cart address passed by ID to a new address, unless it's the ID of the cart's own address of that type, which is updated in place. Carts must never share an address record: editing it through one cart would leave the other's taxes and shipping methods outdated. `updateCartsStep` doesn't copy, so don't pass it another cart's address ID.
- Adding a step to an existing workflow that already uses the same step needs a unique `.config({ name })`, or defining the workflow fails with `Workflow "<id>" has more than one step with id "<name>"`.
- `createCustomerAccountWorkflow` requires the customer's email to match a provider identity's `user_metadata.email`, or its `entity_id` when the provider is `emailpass` or the `entity_id` is an email, ignoring case and surrounding whitespace. Otherwise it throws an `UNAUTHORIZED` error. The check is skipped only when no provider identity has an email this way (e.g. phone auth), so custom providers whose `entity_id` isn't an email should set `user_metadata.email`. Add extra checks through the workflow's `validate` hook.
- `validateAuthCallbackWorkflow` runs a third-party provider's callback for `/auth/{actor_type}/{auth_provider}/callback`. Its `authCallbackValidated` hook gets, only after a successful callback, `provider_data`: what the provider received, as returned (`{ token, user }` for GitHub, `{ token, claims }` for Google, Medusa Cloud and OIDC). The result leaves it out. It must stay unstored: the orchestrator turns `store` on for `idempotent`, `retentionTime`, a timeout, or an async step, a step timeout or retry interval, and then the tokens would be kept in workflow executions. An error thrown in the hook fails the login. Typed fields for provider data are added only when a Core feature reads them (like `user_metadata.email`).
- `deletePaymentSessionsStep` logs and skips provider errors when deleting sessions, except a `MedusaError` whose code is in its `TERMINAL_DELETE_ERROR_CODES` (e.g. `payment_session_already_paid`). That error fails the workflow as is (sessions already deleted aren't recreated, as they weren't paid), so creating a session, or a cart update that refreshes the payment collection, returns it to the client.
