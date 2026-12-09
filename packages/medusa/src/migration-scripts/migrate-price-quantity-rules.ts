import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  BigNumberInput,
  ExecArgs,
  IPricingModuleService,
  PriceDTO,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

const QUANTITY_ATTRIBUTES = ["min_quantity", "max_quantity"]
const BATCH_SIZE = 500

type PriceQuantities = {
  id: string
  min_quantity: BigNumberInput | null
  max_quantity: BigNumberInput | null
  rules_count: number
}

type MigrateBatchInput = {
  updates: PriceQuantities[]
  previous: PriceQuantities[]
  rule_ids: string[]
}

/**
 * Moves a price's quantity rules into its `min_quantity` / `max_quantity`,
 * unless those are already set. Returns the update, the price's current values
 * (to compensate) and the rules to delete, or why the price is skipped.
 */
const buildPriceUpdate = (price: PriceDTO) => {
  const rules = price.price_rules ?? []
  const quantityRules = rules.filter((r) =>
    QUANTITY_ATTRIBUTES.includes(r.attribute)
  )
  const quantities: Record<string, number> = {}

  for (const rule of quantityRules) {
    const value = Number(rule.value)
    if (!Number.isFinite(value)) {
      return { skip: `its ${rule.attribute} rule isn't a number` }
    }
    quantities[rule.attribute] = value
  }

  const previous: PriceQuantities = {
    id: price.id,
    min_quantity: price.min_quantity ?? null,
    max_quantity: price.max_quantity ?? null,
    rules_count: rules.length,
  }

  return {
    previous,
    update: {
      id: price.id,
      min_quantity: previous.min_quantity ?? quantities.min_quantity ?? null,
      max_quantity: previous.max_quantity ?? quantities.max_quantity ?? null,
      rules_count: rules.length - quantityRules.length,
    },
    ruleIds: quantityRules.map((r) => r.id),
  }
}

const updatePriceQuantitiesStep = createStep(
  "migrate-price-quantity-rules-update-prices",
  async (
    { updates, previous }: Omit<MigrateBatchInput, "rule_ids">,
    { container }
  ) => {
    const pricingModule = container.resolve(Modules.PRICING)
    await pricingModule.updatePrices(updates)

    return new StepResponse(void 0, previous)
  },
  async (previous, { container }) => {
    if (!previous?.length) {
      return
    }

    const pricingModule = container.resolve(Modules.PRICING)
    await pricingModule.updatePrices(previous)
  }
)

const softDeletePriceRulesStep = createStep(
  "migrate-price-quantity-rules-delete-price-rules",
  async (ruleIds: string[], { container }) => {
    const pricingModule = container.resolve(Modules.PRICING)
    await pricingModule.softDeletePriceRules(ruleIds)

    return new StepResponse(void 0, ruleIds)
  },
  async (ruleIds, { container }) => {
    if (!ruleIds?.length) {
      return
    }

    const pricingModule = container.resolve(Modules.PRICING)
    await pricingModule.restorePriceRules(ruleIds)
  }
)

const migratePriceQuantityRulesWorkflow = createWorkflow(
  "migrate-price-quantity-rules",
  (input: WorkflowData<MigrateBatchInput>) => {
    updatePriceQuantitiesStep({
      updates: input.updates,
      previous: input.previous,
    })
    softDeletePriceRulesStep(input.rule_ids)

    return new WorkflowResponse(void 0)
  }
)

/**
 * Earlier admin dashboard versions saved price list quantity tiers as
 * `min_quantity` / `max_quantity` price rules. Price calculation only reads
 * the price's `min_quantity` / `max_quantity` columns, so those prices never
 * applied. This moves the rules into the columns and deletes them.
 */
export default async function migratePriceQuantityRules({
  container,
}: ExecArgs) {
  if (!MedusaModule.isInstalled(Modules.PRICING)) {
    return
  }

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const pricingModule = container.resolve<IPricingModuleService>(
    Modules.PRICING
  )

  let lastPriceId: string | undefined
  let migrated = 0

  while (true) {
    // The filter selects prices with a quantity rule, and `price_rules` still
    // loads all of their rules, which are needed to recompute `rules_count`.
    const prices = await pricingModule.listPrices(
      {
        price_rules: { attribute: QUANTITY_ATTRIBUTES },
        ...(lastPriceId ? { id: { $gt: lastPriceId } } : {}),
      },
      { relations: ["price_rules"], order: { id: "ASC" }, take: BATCH_SIZE }
    )

    if (!prices.length) {
      break
    }

    lastPriceId = prices[prices.length - 1].id

    const input: MigrateBatchInput = { updates: [], previous: [], rule_ids: [] }

    for (const price of prices) {
      const result = buildPriceUpdate(price)

      if ("skip" in result) {
        logger.warn(
          `Skipping price ${price.id}: ${result.skip}, update its quantity rules manually`
        )
        continue
      }

      input.updates.push(result.update)
      input.previous.push(result.previous)
      input.rule_ids.push(...result.ruleIds)
    }

    if (input.updates.length) {
      await migratePriceQuantityRulesWorkflow(container).run({ input })
      migrated += input.updates.length
    }
  }

  if (migrated) {
    logger.info(
      `Moved quantity price rules of ${migrated} price(s) to the price's min_quantity / max_quantity`
    )
  }
}
