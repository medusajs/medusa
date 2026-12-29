import { MedusaError } from "../common"

export function validateUpdateSelector(selector: unknown): void {
  if (!selector || typeof selector !== "object" || Array.isArray(selector)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `"selector" must be an object of filters. Pass an empty object to update all records.`
    )
  }
}
