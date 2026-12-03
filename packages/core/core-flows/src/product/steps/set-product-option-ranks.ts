import type { IProductModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"

/**
 * The data to rank a product's options.
 */
export type SetProductOptionRanksStepInput = {
  /**
   * The ID of the product to rank the options of.
   */
  product_id: string
  /**
   * The rank of each of the product's options. The keys are the options' titles,
   * and the values are their respective ranks. Options left out keep their
   * current position as their rank.
   */
  ranks: Record<string, number>
}

export const setProductOptionRanksStepId = "set-product-option-ranks"
/**
 * This step ranks a product's options.
 *
 * @since 2.23.3
 *
 * @example
 * const data = setProductOptionRanksStep({
 *   product_id: "prod_123",
 *   ranks: { Size: 0, Color: 1 },
 * })
 */
export const setProductOptionRanksStep = createStep(
  setProductOptionRanksStepId,
  async (input: SetProductOptionRanksStepInput, { container }) => {
    const service = container.resolve<IProductModuleService>(Modules.PRODUCT)

    const product = await service.retrieveProduct(input.product_id, {
      relations: ["options"],
    })
    // The product's options are returned in their current order
    const options = product.options ?? []
    const previousOrder = options.map((option) => option.id)

    const titles = Object.keys(input.ranks)
    const unknownTitles = titles.filter(
      (title) => !options.some((option) => option.title === title)
    )
    if (unknownTitles.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Cannot rank product options that aren't linked to the product: [${unknownTitles.join(
          ", "
        )}]`
      )
    }

    const ambiguousTitles = titles.filter(
      (title) => options.filter((option) => option.title === title).length > 1
    )
    if (ambiguousTitles.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Cannot rank product options that share their title with another option of the product: [${ambiguousTitles.join(
          ", "
        )}]`
      )
    }

    // Unlisted options keep their position as rank; ties keep the current order
    const order = options
      .map((option, position) => ({
        id: option.id,
        position,
        rank: input.ranks[option.title] ?? position,
      }))
      .sort((a, b) => a.rank - b.rank || a.position - b.position)
      .map((option) => option.id)

    await service.updateProducts(input.product_id, { option_ids: order })

    return new StepResponse(void 0, {
      product_id: input.product_id,
      option_ids: previousOrder,
    })
  },
  async (previous, { container }) => {
    if (!previous) {
      return
    }

    const service = container.resolve<IProductModuleService>(Modules.PRODUCT)

    await service.updateProducts(previous.product_id, {
      option_ids: previous.option_ids,
    })
  }
)
