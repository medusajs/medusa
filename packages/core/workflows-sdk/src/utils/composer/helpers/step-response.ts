import { OrchestrationUtils, isDefined } from "@medusajs/utils"

/**
 * Thrown by `StepResponse.permanentFailure`. The engine does not retry it and
 * passes its compensation input to the step's own compensation.
 */
export class PermanentStepFailureError extends Error {
  // Not own properties, so they stay out of the serialized error.
  readonly #stepResponse?: StepResponse<any>

  constructor(message?: string, stepResponse?: StepResponse<any>) {
    super(message)
    this.name = "PermanentStepFailure"
    this.#stepResponse = stepResponse
  }

  get nonRetryable(): true {
    return true
  }

  get compensateInput(): unknown {
    return this.#stepResponse?.compensateInput
  }

  static isPermanentStepFailureError(
    error: Error
  ): error is PermanentStepFailureError {
    return (
      error instanceof PermanentStepFailureError ||
      error?.name === "PermanentStepFailure"
    )
  }

  getStepResponse() {
    return this.#stepResponse
  }
}

/**
 * Returned by `StepResponse.skip()`.
 */
export class SkipStepResponse {
  readonly __type = "SkipStepResponse"
}

/**
 * This class is used to create the response returned by a step. A step return its data by returning an instance of `StepResponse`.
 *
 * @typeParam TOutput - The type of the output of the step.
 * @typeParam TCompensateInput -
 * The type of the compensation input. If the step doesn't specify any compensation input, then the type of `TCompensateInput` is the same
 * as that of `TOutput`.
 */
export class StepResponse<TOutput, TCompensateInput = TOutput> {
  readonly #__type = OrchestrationUtils.SymbolWorkflowStepResponse
  readonly #output: TOutput
  readonly #compensateInput?: TCompensateInput

  /**
   * The constructor of the StepResponse
   *
   * @typeParam TOutput - The type of the output of the step.
   * @typeParam TCompensateInput -
   * The type of the compensation input. If the step doesn't specify any compensation input, then the type of `TCompensateInput` is the same
   * as that of `TOutput`.
   */
  constructor(
    /**
     * The output of the step.
     */
    output?: TOutput,
    /**
     * The input to be passed as a parameter to the step's compensation function. If not provided, the `output` will be provided instead.
     */
    compensateInput?: TCompensateInput
  ) {
    if (isDefined(output)) {
      this.#output = output
    }
    this.#compensateInput = (
      isDefined(compensateInput) ? compensateInput : output
    ) as TCompensateInput
  }

  /**
   * Creates a StepResponse that indicates that the step has failed and the retry mechanism should not kick in anymore.
   *
   * @param message - An optional message to be logged.
   *
   * @example
   * import { Product } from "@medusajs/medusa"
   * import {
   *   createStep,
   *   StepResponse,
   *   createWorkflow
   * } from "@medusajs/workflows-sdk"
   *
   * interface CreateProductInput {
   *   title: string
   * }
   *
   * export const createProductStep = createStep(
   *   "createProductStep",
   *   async function (
   *     input: CreateProductInput,
   *     context
   *   ) {
   *     const productService = context.container.resolve(
   *       "productService"
   *     )
   *
   *     try {
   *       const product = await productService.createProducts(input)
   *       return new StepResponse({
   *         product
   *       }, {
   *         product_id: product.id
   *       })
   *     } catch (e) {
   *       return StepResponse.permanentFailure(`Couldn't create the product: ${e}`)
   *     }
   *   }
   * )
   *
   * interface WorkflowInput {
   *  title: string
   * }
   *
   * const myWorkflow = createWorkflow<
   *     WorkflowInput,
   *     Product
   *   >("my-workflow", (input) => {
   *    // Everything here will be executed and resolved later
   *    // during the execution. Including the data access.
   *
   *     const product = createProductStep(input)
   *   }
   * )
   *
   * myWorkflow()
   *   .run({
   *     input: {
   *       title: "Shirt"
   *     }
   *   })
   *   .then(({ errors, result }) => {
   *     if (errors.length) {
   *       errors.forEach((err) => {
   *         if (typeof err.error === "object" && "message" in err.error) {
   *           console.error(err.error.message)
   *         } else {
   *           console.error(err.error)
   *         }
   *       })
   *     }
   *     console.log(result)
   *   })
   */
  static permanentFailure(
    message = "Permanent failure",
    compensateInput?: unknown
  ): never {
    const response = isDefined(compensateInput)
      ? new StepResponse(compensateInput)
      : undefined
    throw new PermanentStepFailureError(message, response)
  }

  static skip(): SkipStepResponse {
    return new SkipStepResponse()
  }

  /**
   * @internal
   */
  get __type() {
    return this.#__type
  }

  /**
   * @internal
   */
  get output(): TOutput {
    return this.#output
  }

  /**
   * @internal
   */
  get compensateInput(): TCompensateInput {
    return this.#compensateInput as TCompensateInput
  }

  /**
   * @internal
   */
  toJSON() {
    return {
      __type: this.#__type,
      output: this.#output,
      compensateInput: this.#compensateInput,
    }
  }
}
