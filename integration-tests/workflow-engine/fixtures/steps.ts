import type { WorkflowStepConfig } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  StepExecutionContext,
  StepResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  nodeRuntime,
  perform,
  ScriptedFailure,
  Script,
  StepCall,
} from "../harness/runtime"

/**
 * What every scripted step receives: the run's script and, to make the step
 * depend on others, their outputs.
 */
export interface StepInput {
  script?: Script
  after?: unknown
}

/**
 * What every scripted step returns, so the invariant checker can tell which
 * attempt on which node produced a stored output.
 */
export interface StepOutput {
  step: string
  node: string
  attempt: number
}

function callOf(ctx: StepExecutionContext): StepCall {
  return {
    runId: ctx.runId,
    transactionId: ctx.transactionId,
    workflowId: ctx.workflowId,
    step: ctx.stepName,
    attempt: ctx.attempt,
  }
}

async function emitStepEvent(ctx: StepExecutionContext) {
  const eventBus = ctx.container.resolve(Modules.EVENT_BUS)
  await eventBus.emit({
    name: "e2e.step",
    data: {
      runId: ctx.runId,
      transactionId: ctx.transactionId,
      step: ctx.stepName,
      attempt: ctx.attempt,
      node: nodeRuntime().node,
    },
    metadata: { eventGroupId: ctx.eventGroupId },
  })
}

/**
 * A step that plays `input.script[name]` and records it in the journal. Its
 * compensation receives the script with its output, so a scripted
 * compensation failure applies to steps that succeeded.
 */
export function scriptedStep(
  name: string,
  config: WorkflowStepConfig & { waitsForCompletion?: boolean } = {}
) {
  const { waitsForCompletion, ...stepConfig } = config
  return createStep(
    { name, ...stepConfig },
    async (input: StepInput, ctx) => {
      const script = input?.script?.[ctx.stepName]
      try {
        await perform(callOf(ctx), "invoke", script, {
          emit: () => emitStepEvent(ctx),
        })
      } catch (error) {
        if (error instanceof ScriptedFailure && error.permanent) {
          return StepResponse.permanentFailure(error.message)
        }
        throw error
      }
      if (waitsForCompletion) {
        // An async step that returns nothing waits for setStepSuccess or
        // setStepFailure.
        return undefined as unknown as StepResponse<StepOutput, unknown>
      }
      const output: StepOutput = {
        step: ctx.stepName,
        node: nodeRuntime().node,
        attempt: ctx.attempt,
      }
      return new StepResponse(output, { script: input?.script, output })
    },
    async (compensateInput: { script?: Script } | undefined, ctx) => {
      await perform(
        callOf(ctx),
        "compensate",
        compensateInput?.script?.[ctx.stepName]
      )
    }
  )
}
