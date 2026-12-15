import { MedusaRequest, MedusaResponse } from "../../../types"

export function POST(req: MedusaRequest, res: MedusaResponse) {
  const validator = req.additionalDataValidator
  res.json({
    hasValidator: !!validator,
    valid: validator
      ? validator.safeParse((req.body as any)?.additional_data).success
      : null,
  })
}
