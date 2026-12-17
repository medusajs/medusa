import {
  createStep,
  createWorkflow,
  StepResponse,
  type WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import type { RewardsService } from "../modules/rewards"

const calculatePoints = createStep(
  "fixture-calculate-points",
  async (amount: number, { container }) => {
    const rewards = container.resolve<RewardsService>("rewards")
    return new StepResponse(await rewards.points(amount))
  }
)

export const rewardWorkflow = createWorkflow(
  "fixture-reward",
  function (input: WorkflowData<{ id: string; amount: number }>) {
    const points = calculatePoints(input.amount)
    emitEventStep({
      eventName: "fixture.rewarded",
      data: { id: input.id, points },
    })
    return new WorkflowResponse(points)
  }
)
