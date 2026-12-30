import {
  FilterablePaymentCollectionProps,
  IPaymentModuleService,
  PaymentCollectionUpdatableFields,
} from "@medusajs/framework/types"
import {
  Modules,
  getSelectsAndRelationsFromObjectArray,
  isPresent,
} from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { buildRestoreData } from "../../common/utils/build-restore-data"

/**
 * The data to update a payment collection.
 */
export interface UpdatePaymentCollectionStepInput {
  /**
   * The filters to select the payment collections to update.
   */
  selector: FilterablePaymentCollectionProps
  /**
   * The data to update in the selected payment collections.
   */
  update: PaymentCollectionUpdatableFields
}

export const updatePaymentCollectionStepId = "update-payment-collection"
/**
 * This step updates payment collections matching the specified filters.
 * 
 * @example
 * const data = updatePaymentCollectionStep({
 *   selector: {
 *     id: "paycol_123",
 *   },
 *   update: {
 *     amount: 10,
 *   }
 * })
 */
export const updatePaymentCollectionStep = createStep(
  updatePaymentCollectionStepId,
  async (data: UpdatePaymentCollectionStepInput, { container }) => {
    if (!isPresent(data) || !isPresent(data.selector)) {
      return new StepResponse([], [])
    }

    const paymentModuleService = container.resolve<IPaymentModuleService>(
      Modules.PAYMENT
    )

    // The status isn't restored, since the payment's status in the provider can't be.
    const { status: _status, ...update } = data.update
    const updatesAmount = "amount" in update

    const { selects, relations } = getSelectsAndRelationsFromObjectArray(
      [update],
      {
        objectFields: ["metadata", "amount"],
        requiredFields: updatesAmount ? ["id", "raw_amount"] : ["id"],
      }
    )

    const prevData = await paymentModuleService.listPaymentCollections(
      data.selector,
      {
        select: selects,
        relations,
      }
    )

    const updated = await paymentModuleService.updatePaymentCollections(
      data.selector,
      data.update
    )

    return new StepResponse(
      updated,
      prevData.map((prev) => ({
        ...buildRestoreData(prev, update),
        // The raw amount keeps the full precision
        ...(updatesAmount ? { amount: prev.raw_amount ?? prev.amount } : {}),
      }))
    )
  },
  async (prevData, { container }) => {
    if (!prevData?.length) {
      return
    }
    const paymentModuleService = container.resolve<IPaymentModuleService>(
      Modules.PAYMENT
    )

    await paymentModuleService.upsertPaymentCollections(prevData)
  }
)
