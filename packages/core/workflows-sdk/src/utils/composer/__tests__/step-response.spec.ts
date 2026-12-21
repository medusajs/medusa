import { parseStringifyIfNecessary } from "@medusajs/utils"
import {
  PermanentStepFailureError,
  StepResponse,
} from "../helpers/step-response"

describe("StepResponse.permanentFailure", () => {
  it("throws an error that serializes without its step response", () => {
    let error: PermanentStepFailureError | undefined
    try {
      StepResponse.permanentFailure("failed", { id: "to-undo" })
    } catch (e) {
      error = e as PermanentStepFailureError
    }

    expect(error!.nonRetryable).toBe(true)
    expect(error!.compensateInput).toEqual({ id: "to-undo" })
    expect(Object.keys(error!)).toEqual(["name"])
    expect(parseStringifyIfNecessary({ error })).toEqual({
      error: { name: "PermanentStepFailure", message: "failed" },
    })
  })
})
