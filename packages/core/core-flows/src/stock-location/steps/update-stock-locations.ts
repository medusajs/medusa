import {
  FilterableStockLocationProps,
  IStockLocationService,
  UpdateStockLocationInput,
  UpdateStockLocationWithIdInput,
} from "@medusajs/framework/types"
import {
  Modules,
  getSelectsAndRelationsFromObjectArray,
} from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { buildRestoreData } from "../../common/utils/build-restore-data"

/**
 * The data to update stock locations.
 */
type StepInput =
  | {
      /**
       * The filters to select stock locations to update.
       */
      selector: FilterableStockLocationProps
      /**
       * The data to update stock locations with.
       */
      update: UpdateStockLocationInput
    }
  | UpdateStockLocationWithIdInput[]

export const updateStockLocationsStepId = "update-stock-locations-step"
/**
 * This step updates stock locations matching the specified filters.
 * 
 * @example
 * const data = updateStockLocationsStep({
 *   selector: {
 *     id: "sloc_123"
 *   },
 *   update: {
 *     name: "European Warehouse"
 *   }
 * })
 *
 * @example
 * To update each stock location with different data, pass an array:
 *
 * const data = updateStockLocationsStep([
 *   {
 *     id: "sloc_123",
 *     name: "European Warehouse"
 *   }
 * ])
 */
export const updateStockLocationsStep = createStep(
  updateStockLocationsStepId,
  async (input: StepInput, { container }) => {
    const stockLocationService = container.resolve<IStockLocationService>(
      Modules.STOCK_LOCATION
    )
    const { selects, relations } = getSelectsAndRelationsFromObjectArray(
      Array.isArray(input) ? input : [input.update],
      { objectFields: ["metadata"] }
    )

    const dataBeforeUpdate = await stockLocationService.listStockLocations(
      Array.isArray(input) ? { id: input.map((i) => i.id) } : input.selector,
      {
        select: selects,
        relations,
      }
    )

    const updatedStockLocations = Array.isArray(input)
      ? await stockLocationService.updateStockLocations(input)
      : await stockLocationService.updateStockLocations(
          input.selector,
          input.update
        )

    return new StepResponse(
      updatedStockLocations,
      dataBeforeUpdate.map((prev) =>
        buildRestoreData(
          prev,
          Array.isArray(input)
            ? input.find((i) => i.id === prev.id)!
            : input.update
        )
      )
    )
  },
  async (revertInput, { container }) => {
    if (!revertInput?.length) {
      return
    }

    const stockLocationService = container.resolve<IStockLocationService>(
      Modules.STOCK_LOCATION
    )

    await stockLocationService.upsertStockLocations(revertInput)
  }
)
