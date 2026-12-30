import {
  ITaxModuleService,
  UpdateTaxRegionDTO,
} from "@medusajs/framework/types"
import {
  Modules,
  getSelectsAndRelationsFromObjectArray,
  removeUndefined,
} from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { buildRestoreData } from "../../common/utils/build-restore-data"

/**
 * The tax regions to update.
 */
export type UpdateTaxRegionsStepInput = UpdateTaxRegionDTO[]

export const updateTaxRegionsStepId = "update-tax-regions"
/**
 * This step updates tax regions.
 * 
 * @example
 * const data = updateTaxRegionsStep([
 *   {
 *     id: "txreg_123",
 *     province_code: "CA",
 *   }
 * ])
 */
export const updateTaxRegionsStep = createStep(
  updateTaxRegionsStepId,
  async (data: UpdateTaxRegionDTO[], { container }) => {
    const service = container.resolve<ITaxModuleService>(Modules.TAX)

    if (!data.length) {
      return new StepResponse([], [])
    }

    const updateData = removeUndefined(
      data.map((d) => ({
        id: d.id,
        province_code: d.province_code,
        metadata: d.metadata,
        provider_id: d.provider_id,
      }))
    )

    const { selects, relations } = getSelectsAndRelationsFromObjectArray(
      updateData,
      { objectFields: ["metadata"] }
    )

    const prevData = await service.listTaxRegions(
      { id: data.map((d) => d.id) },
      {
        select: selects,
        relations,
      }
    )

    const taxRegions = await service.updateTaxRegions(updateData)

    const updateById = new Map(updateData.map((d) => [d.id, d]))

    return new StepResponse(
      taxRegions,
      prevData.map((prev) => buildRestoreData(prev, updateById.get(prev.id)!))
    )
  },
  async (prevData, { container }) => {
    if (!prevData?.length) {
      return
    }

    const service = container.resolve<ITaxModuleService>(Modules.TAX)

    await service.updateTaxRegions(prevData)
  }
)
