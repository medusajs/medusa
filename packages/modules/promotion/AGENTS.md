# @medusajs/promotion

Commerce module that stores promotions, campaigns, and campaign budgets, and computes the discount adjustments to apply to cart items and shipping methods. Registered as `Modules.PROMOTION` (`"promotion"`).

## Using this package

- Loaded by default through `defineConfig` (`@medusajs/medusa/promotion`); no options, no providers. Only add it to `modules` in `medusa-config.ts` to override it.
- Resolve it in steps, workflows, or routes:

```ts
import { Modules } from "@medusajs/framework/utils"
import type { IPromotionModuleService } from "@medusajs/framework/types"

const promotionModuleService: IPromotionModuleService =
  container.resolve(Modules.PROMOTION)
```

- Prefer the existing workflows in `@medusajs/core-flows` (cart promotion workflows, `registerUsageStep` in `core-flows/src/promotion/steps/register-usage.ts`, whose compensation calls `revertUsage`) over calling the service directly.
- Enums (`PromotionType`, `PromotionStatus`, `ApplicationMethodType`, `ApplicationMethodTargetType`, `ApplicationMethodAllocation`, `ApplicationMethodTargetSelectionStrategy`, `CampaignBudgetType`, `ComputedActions`) come from `@medusajs/framework/utils`.

### Data models (`src/models`)

- `Promotion` (`promo_`): `code` (unique among non-deleted), `type` (`standard` | `buyget`), `status` (`draft` | `active` | `inactive`), `is_automatic`, `is_tax_inclusive`, `limit` / `used`, `campaign`, `application_method`, `rules`.
- `ApplicationMethod` (`proappmet_`): `value`, `currency_code`, `type`, `target_type` (`order` | `items` | `shipping_methods`), `allocation` (`each` | `across` | `once`), `max_quantity`, `line_item_min_quantity`, `apply_to_quantity`, `buy_rules_min_quantity`, `target_selection_strategy` (`most_expensive_first` | `cheapest_first`, default `most_expensive_first`), `target_rules`, `buy_rules`.
- `PromotionRule` (`prorul_`) + `PromotionRuleValue` (`prorulval_`): `attribute`, `operator`, `values`. Shared by promotion rules, target rules, and buy rules.
- `Campaign` (`procamp_`), `CampaignBudget` (`probudg_`, type `spend` | `usage` | `use_by_attribute` | `spend_by_attribute`), `CampaignBudgetUsage` (`probudgus_`, per-attribute-value usage).

### Service methods (`src/services/promotion-module.ts`)

Generated CRUD for every model above, plus custom methods:

- `computeActions(codes, context, { prevent_auto_promotions, skip_usage_limit_checks })`: returns `addItemAdjustment`, `addShippingMethodAdjustment`, `remove*Adjustment`, `campaignBudgetExceeded`, `promotionLimitExceeded` actions. Automatic promotions are included unless `prevent_auto_promotions` is set.
- `registerUsage(computedActions, registrationContext)` / `revertUsage(...)`: increment/decrement `promotion.used` and campaign budget usage.
- `listActivePromotions(filters, config)`: `status: active` and campaign within `starts_at` / `ends_at`.
- Overridden `createPromotions`, `updatePromotions`, `createCampaigns`, `updateCampaigns` (nested application method, rules, budget).
- Rules: `addPromotionRules`, `addPromotionTargetRules`, `addPromotionBuyRules`, `updatePromotionRules`, `removePromotionRules`, `removePromotionTargetRules`, `removePromotionBuyRules`.
- Campaigns: `addPromotionsToCampaign`, `removePromotionsFromCampaign`.

### Events and links

- Emits the module's internal CRUD events (`promotion.<model>.created|updated|deleted|restored`) through `MedusaService`.
- Module links (`packages/modules/link-modules/src/definitions`): `cart-promotion` (`cart_promotion`), `order-promotion` (`order_promotion`), and read-only `line-item-adjustment-promotion`.

Docs: https://docs.medusajs.com/resources/commerce-modules/promotion.md, https://docs.medusajs.com/resources/commerce-modules/promotion/actions.md, https://docs.medusajs.com/resources/commerce-modules/promotion/campaign.md, https://docs.medusajs.com/resources/commerce-modules/promotion/application-method.md

## Architecture

- `src/utils/compute-actions/`: `line-items.ts`, `shipping-methods.ts`, `buy-get.ts`, `usage.ts`, `sort-by-price.ts`. `buyget` promotions are applied before `standard` (`sortByBuyGetType`); each promotion discounts the amount remaining after earlier promotions in the same call.
- `build-promotion-rule-query-filter-from-context.ts` pre-filters automatic promotions in SQL from the context before rules are evaluated in memory.
- `src/utils/validations/`: application method and rule validation (`validateApplicationMethodAttributes`, `validatePromotionRuleAttributes`, `areRulesValidForContext`, `evaluateRuleValueCondition`).

## Development

```bash
cd packages/modules/promotion
yarn build
yarn test                       # unit tests under src
yarn test:integration           # integration-tests/__tests__ (needs Postgres, DB_* env vars)
yarn test:integration integration-tests/__tests__/services/promotion-module/compute-actions.spec.ts
yarn migration:create           # after any change in src/models
```

- Integration tests: `integration-tests/__tests__/services/promotion-module/` (`compute-actions`, `register-usage`, `revert-usage`, `campaign`, `promotion`), fixtures in `integration-tests/__fixtures__/`. They use `moduleIntegrationTestRunner` from `@medusajs/test-utils`.

## Gotchas

- `registerUsage` and `revertUsage` must run inside a transaction: both take `SELECT ... FOR UPDATE` locks on `promotion` and `promotion_campaign_budget` rows through `lockUsageRows_` (ordered by id, `lock_timeout = '3s'`) and throw `UNEXPECTED_STATE` otherwise. Re-reads, including per-attribute usage rows, use `options: { refresh: true }`; keep that when touching this code.
- `registerUsage` throws `NOT_ALLOWED` for a code whose promotion is inactive, deleted, or outside its campaign dates, so a cart holding it can't be completed. Codes that match no promotion at all are skipped.
- Exceeding `promotion.limit` or a budget limit in `registerUsage` throws `NOT_ALLOWED`; `computeActions` instead returns `promotionLimitExceeded` / `campaignBudgetExceeded` actions unless `skip_usage_limit_checks` is set. A `spend` / `spend_by_attribute` budget is checked against the sum of all adjustments in the same `computeActions` call (as `registerUsage` does), so a promotion whose adjustments don't all fit gets none of them, only a single `campaignBudgetExceeded` action. A `usage` / `use_by_attribute` budget counts each distinct promotion of the campaign once, so applying two codes of one campaign uses 2 (several adjustments of the same code still count once).
- `use_by_attribute` and `spend_by_attribute` budgets require the budget `attribute` value (e.g. `customer_id`) in the compute context. Without it, `computeActions` skips automatic promotions and throws `INVALID_DATA` for code-applied ones. Per-attribute usage (count or spent amount) is stored in `CampaignBudgetUsage`; the budget's own `used` is only an aggregate.
- A rule whose attribute is missing from the context fails, except for the `ne` operator, which passes. The SQL prefilter (`build-promotion-rule-query-filter-from-context.ts`) and `evaluateRuleValueCondition` must agree on this.
- Rule attributes for target rules are prefixed by scope (`items.` / `shipping_methods.`); the prefix is stripped before evaluating against the item or shipping method.
- `buyget` promotions require `apply_to_quantity`, `buy_rules_min_quantity`, and `max_quantity >= apply_to_quantity`; `max_quantity` is not allowed with `across` allocation; percentage values must be 0-100.
- With `each` allocation, `max_quantity` is shared between line items of the same `variant_id` (`src/utils/compute-actions/line-items.ts`), so splitting a variant over several lines (e.g. with different metadata) discounts no more units than one line would. Lines without a `variant_id` each get their own quota, and different variants each get the full `max_quantity`.
- With `once` allocation, every unit the quota reaches uses it, even when an earlier promotion already discounted it fully (`src/utils/compute-actions/line-items.ts`). Splitting a line can't free quota for pricier items.
- `target_selection_strategy` only matters for `buyget` promotions: the buy side always reserves the most expensive eligible units, and `cheapest_first` discounts the cheapest units left over instead of the most expensive ones. Any value other than `most_expensive_first` on a `standard` promotion throws `INVALID_DATA`.
- `line_item_min_quantity` is checked per line item in `getValidItemsForPromotion` (`src/utils/compute-actions/line-items.ts`): a line qualifies only when its own quantity reaches the threshold, and quantities are never summed across lines. It is an eligibility filter, so it means the same for every allocation: with `once`, the `max_quantity` quota is spent only on qualifying lines; with `across`, the amount is split only over qualifying lines. It is only allowed on `standard` promotions with `target_type: items` (`buyget` uses `buy_rules_min_quantity`), must be an integer >= 1, and `null` clears it. Updating `target_type` away from `items` clears it, like `max_quantity` is cleared for `across`.
