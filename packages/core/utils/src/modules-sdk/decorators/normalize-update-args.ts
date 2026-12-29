import { isString } from "../../common"
import { validateUpdateSelector } from "../validate-update-selector"
import { MedusaContextType } from "./context-parameter"

const isContext = (value: any): boolean =>
  value?.__type === MedusaContextType || !!value?.transactionManager

/**
 * Lets an `update(idOrSelector, data, sharedContext)` method also accept
 * `{ id, ...data }`, `{ selector, data }`, or an array of either as its only
 * argument, optionally followed by the shared context.
 *
 * Single objects are converted to the positional arguments. Arrays are passed
 * as the first argument with the shared context moved to its own position, and
 * the method is responsible for handling them, for example with
 * `normalizeBulkUpdateInput`.
 *
 * It must be applied above `@InjectManager`, which reads the shared context
 * from its position.
 *
 * @since 2.25.8
 *
 * @example
 * ```ts
 * @NormalizeUpdateArgs()
 * @InjectManager()
 * @EmitEvents()
 * async updateStores(idOrSelectorOrData, data, @MedusaContext() sharedContext = {}) {}
 * ```
 */
export function NormalizeUpdateArgs(): MethodDecorator {
  return function (
    target: any,
    propertyKey: string | symbol,
    descriptor: any
  ): void {
    const originalMethod = descriptor.value

    descriptor.value = async function (...args: any[]) {
      const [input, sharedContext] = args
      const hasOnlyInput =
        args.length === 1 || (args.length === 2 && isContext(sharedContext))

      if (!hasOnlyInput || isString(input)) {
        return originalMethod.apply(this, args)
      }

      if (Array.isArray(input) || typeof input !== "object" || !input) {
        return originalMethod.call(this, input, undefined, sharedContext)
      }

      if ("selector" in input) {
        const { selector, data } = input
        validateUpdateSelector(selector)

        return originalMethod.call(this, selector, data, sharedContext)
      }

      if (isString(input.id)) {
        const { id, ...data } = input
        return originalMethod.call(this, id, data, sharedContext)
      }

      const logger = Object.keys(this.__container__ ?? {}).includes("logger")
        ? this.__container__.logger
        : console
      logger.warn(
        `${String(
          propertyKey
        )} was called with an object that has neither an "id" nor a "selector", so nothing is updated. Pass { id, ...data } or { selector, data } instead.`
      )

      return originalMethod.call(this, input, undefined, sharedContext)
    }
  }
}
