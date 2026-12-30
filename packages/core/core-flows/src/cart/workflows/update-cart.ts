import {
  AdditionalData,
  CartDTO,
  UpdateCartWorkflowInputDTO,
} from "@medusajs/framework/types"
import {
  CartWorkflowEvents,
  isDefined,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  createHook,
  createStep,
  createWorkflow,
  parallelize,
  StepResponse,
  transform,
  when,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep, useQueryGraphStep } from "../../common"
import { deleteLineItemsStep } from "../../line-item"
import { acquireLockStep, releaseLockStep } from "../../locking"
import {
  FindOrCreateCustomerOutputStepOutput,
  findOrCreateCustomerStep,
  findSalesChannelStep,
  updateCartsStep,
  validateCartStep,
} from "../steps"
import { validateSalesChannelStep } from "../steps/validate-sales-channel"
import { copyCartAddress } from "../utils/copy-cart-address"
import { refreshCartItemsWorkflow } from "./refresh-cart-items"

/**
 * The data to update the cart, along with custom data that's passed to the workflow's hooks.
 */
export type UpdateCartWorkflowInput = UpdateCartWorkflowInputDTO &
  AdditionalData

interface PrepareCartToUpdateStepInput {
  input: UpdateCartWorkflowInput
  region: any
  customer: FindOrCreateCustomerOutputStepOutput
  salesChannel: { id: string } | null
  cartToUpdate: {
    region?: { id?: string } | null
    shipping_address?: { id?: string } | null
    billing_address?: { id?: string } | null
  }
}

/**
 * This step builds the cart update payload: it resolves the currency and region
 * from the (possibly new) region, reconciles the shipping address against the
 * region's countries, and applies customer and sales channel changes. It throws
 * an error if the shipping address country isn't within the region. If an address
 * ID isn't of the cart's own address, that address is copied to a new one.
 */
export const prepareCartToUpdateStep = createStep(
  "prepare-cart-to-update",
  async (data: PrepareCartToUpdateStepInput, { container }) => {
    const { promo_codes, additional_data: _, ...updateCartData } = data.input

    const data_ = {
      ...updateCartData,
      currency_code: data.region?.currency_code,
      region_id: data.region?.id, // This is either the region from the input or the region from the cart or null
    }

    for (const field of ["shipping_address", "billing_address"] as const) {
      const address = data.input[field]

      if (!address || !("id" in address) || !address.id) {
        continue
      }

      const { id, ...overrides } = address
      if (id !== data.cartToUpdate[field]?.id) {
        data_[field] = {
          ...(await copyCartAddress(id, container)),
          ...overrides,
        }
      }
    }

    // When the region is updated, we do a few things:
    // - We need to make sure the provided shipping address country code is in the new region
    // - We clear the shipping address if the new region has more than one country
    const regionIsNew = data.region?.id !== data.cartToUpdate.region?.id
    const shippingAddress = data_.shipping_address

    if (shippingAddress?.country_code && data.region.countries.length) {
      const countryCode = shippingAddress.country_code.toLowerCase()
      const country = data.region.countries.find(
        (c: { iso_2: string }) => c.iso_2.toLowerCase() === countryCode
      )

      if (!country) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Country with code ${shippingAddress.country_code} is not within region ${data.region.name}`
        )
      }

      data_.shipping_address = {
        ...shippingAddress,
        country_code: country.iso_2,
      }
    } else if (
      shippingAddress &&
      !("id" in shippingAddress) &&
      data.region?.countries?.length === 1
    ) {
      data_.shipping_address = {
        ...shippingAddress,
        country_code: data.region.countries[0].iso_2,
      }
    }

    if (regionIsNew) {
      if (data.region.countries.length === 1) {
        data_.shipping_address = {
          country_code: data.region.countries[0].iso_2,
        }
      }

      if (!data_.shipping_address?.country_code) {
        data_.shipping_address = null
      }
    }

    if (isDefined(updateCartData.email) && data.customer?.customer) {
      const currentCustomer = data.customer.customer!
      data_.customer_id = currentCustomer.id

      // registered customers can update the cart email
      if (currentCustomer.has_account) {
        data_.email = updateCartData.email
      } else {
        data_.email = data.customer.email
      }
    }

    if (isDefined(updateCartData.sales_channel_id)) {
      data_.sales_channel_id = data.salesChannel!.id
    }

    return new StepResponse(data_)
  }
)

export const updateCartWorkflowId = "update-cart"
/**
 * This workflow updates a cart and returns it. You can update the cart's region, address, and more. This workflow is executed by the
 * [Update Cart Store API Route](https://docs.medusajs.com/api/store/carts/update-a-cart).
 *
 * :::note
 *
 * This workflow doesn't allow updating a cart's line items. Instead, use {@link addToCartWorkflow} and {@link updateLineItemInCartWorkflow}.
 *
 * :::
 *
 * This workflow has a hook that allows you to perform custom actions on the updated cart. For example, you can pass custom data under the `additional_data` property of the Update Cart API route,
 * then update any associated details related to the cart in the workflow's hook.
 *
 * You can also use this workflow within your customizations or your own custom workflows, allowing you to wrap custom logic around updating a cart.
 *
 * @example
 * const { result } = await updateCartWorkflow(container)
 * .run({
 *   input: {
 *     id: "cart_123",
 *     region_id: "region_123",
 *     shipping_address: {
 *       first_name: "John",
 *       last_name: "Doe",
 *       address_1: "1234 Main St",
 *       city: "San Francisco",
 *       country_code: "US",
 *       postal_code: "94111",
 *       phone: "1234567890",
 *     },
 *     additional_data: {
 *       external_id: "123"
 *     }
 *   }
 * })
 *
 * @summary
 *
 * Update a cart's details, such as region, address, and more.
 *
 * @property hooks.validate - This hook is executed before all operations. You can consume this hook to perform any custom validation. If validation fails, you can throw an error to stop the workflow execution.
 * @property hooks.cartUpdated - This hook is executed after a cart is update. You can consume this hook to perform custom actions on the updated cart.
 */
export const updateCartWorkflow = createWorkflow(
  {
    name: updateCartWorkflowId,
    idempotent: false,
  },
  (input: WorkflowData<UpdateCartWorkflowInput>) => {
    acquireLockStep({
      key: input.id,
      timeout: 2,
      ttl: 10,
    })

    const { data: cartToUpdate } = useQueryGraphStep({
      entity: "cart",
      filters: { id: input.id },
      fields: [
        "id",
        "email",
        "customer_id",
        "sales_channel_id",
        "locale",
        "shipping_address.*",
        "billing_address.id",
        "region.*",
        "region.countries.*",
      ],
      pagination: {
        take: 1,
      },
      options: {
        throwIfKeyNotFound: true,
        isList: false,
      },
    }).config({ name: "get-cart" })

    validateCartStep({ cart: cartToUpdate })

    const cartDataInput = transform(
      { input, cartToUpdate },
      (data: { input: UpdateCartWorkflowInput; cartToUpdate: CartDTO }) => {
        return {
          sales_channel_id:
            data.input.sales_channel_id ?? data.cartToUpdate.sales_channel_id,
          customer_id: data.cartToUpdate.customer_id,
          email: data.input.email ?? data.cartToUpdate.email,
        }
      }
    )

    const [salesChannel, customer] = parallelize(
      findSalesChannelStep({
        salesChannelId: cartDataInput.sales_channel_id,
      }),
      findOrCreateCustomerStep({
        customerId: cartDataInput.customer_id,
        email: cartDataInput.email,
        hasAccount: false,
      })
    )

    validateSalesChannelStep({ salesChannel })

    const newRegion = when("should-fetch-region", { input }, (data) => {
      return !!data.input.region_id
    }).then(() => {
      const { data: newRegion } = useQueryGraphStep({
        entity: "region",
        filters: { id: input.region_id },
        fields: ["id", "countries.*", "currency_code", "name"],
        pagination: {
          take: 1,
        },
        options: {
          throwIfKeyNotFound: true,
          isList: false,
          cache: {
            enable: true,
          },
        },
      }).config({ name: "get-region" })

      return newRegion
    })

    // The tax lines of a cart depend on its shipping address (primarily the
    // country, but also province/postal code/city for regional rates). When
    // any of these change, the taxes must be fully recomputed. Comparing
    // against the current cart address avoids forcing a needless refresh when
    // an unchanged address is resent alongside another update.
    const taxRelevantAddressChanged = transform(
      { input, cartToUpdate },
      ({ input, cartToUpdate }) => {
        const next = input.shipping_address

        if (!next) {
          return false
        }

        const prev = cartToUpdate?.shipping_address

        // A provided field only counts as a change when it differs from the
        // current address. Country codes are persisted in lower-case, so we
        // compare them case-insensitively to avoid forcing a refresh when an
        // unchanged address is resent with a different casing.
        const changed = (nextValue?: string, prevValue?: string) =>
          nextValue !== undefined && nextValue !== prevValue

        // When the address is referenced by id, that id may point to a
        // different (tax-relevant) address than the one currently on the cart.
        const nextId = "id" in next ? next.id : undefined

        return (
          changed(nextId, prev?.id) ||
          changed(
            next.country_code?.toLowerCase(),
            prev?.country_code?.toLowerCase()
          ) ||
          changed(next.province, prev?.province) ||
          changed(next.postal_code, prev?.postal_code) ||
          changed(next.city, prev?.city)
        )
      }
    )

    const region = transform({ cartToUpdate, newRegion }, (data) => {
      return data.newRegion ?? data.cartToUpdate.region
    })

    const cartInput = prepareCartToUpdateStep({
      input,
      region,
      customer,
      salesChannel,
      cartToUpdate,
    })

    const validate = createHook("validate", {
      input: cartInput,
      cart: cartToUpdate,
    })

    /*
    when({ cartInput }, ({ cartInput }) => {
      return isDefined(cartInput.customer_id) || isDefined(cartInput.email)
    }).then(() => {
      emitEventStep({
        eventName: CartWorkflowEvents.CUSTOMER_UPDATED,
        data: { id: input.id },
      }).config({ name: "emit-customer-updated" })
    })
    */

    const regionUpdated = transform(
      { input, cartToUpdate },
      ({ input, cartToUpdate }) => {
        return (
          isDefined(input.region_id) &&
          input.region_id !== cartToUpdate?.region?.id
        )
      }
    )

    when(
      "should-emit-region-updated",
      { regionUpdated },
      ({ regionUpdated }) => {
        return !!regionUpdated
      }
    ).then(() => {
      emitEventStep({
        eventName: CartWorkflowEvents.REGION_UPDATED,
        data: { id: input.id },
      }).config({ name: "emit-region-updated" })
    })

    // Get the new locale code if it's being updated
    const newLocaleCode = transform(
      { input, cartToUpdate },
      ({ input, cartToUpdate }) => {
        if (isDefined(input.locale) && input.locale !== cartToUpdate?.locale) {
          return input.locale
        }
        return undefined
      }
    )

    parallelize(
      updateCartsStep([cartInput]),
      emitEventStep({
        eventName: CartWorkflowEvents.UPDATED,
        data: { id: input.id },
      })
    )

    // In case the region is updated, we might have a new currency OR tax inclusivity setting
    // Therefore, we need to delete line items with a custom price for good measure
    when("should-delete-line-items", { regionUpdated }, ({ regionUpdated }) => {
      return !!regionUpdated
    }).then(() => {
      const lineItems = useQueryGraphStep({
        entity: "line_items",
        filters: {
          cart_id: input.id,
          is_custom_price: true,
        },
        fields: ["id"],
      })

      const lineItemIds = transform({ lineItems }, ({ lineItems }) => {
        return lineItems.data.map((i) => i.id)
      })

      deleteLineItemsStep(lineItemIds)
    })

    const refreshCartItemsInput = transform(
      { cartInput, input, newRegion, newLocaleCode, taxRelevantAddressChanged },
      ({
        cartInput,
        input,
        newRegion,
        newLocaleCode,
        taxRelevantAddressChanged,
      }) => {
        return {
          cart_id: cartInput.id,
          promo_codes: input.promo_codes,
          force_refresh:
            !!newRegion || !!newLocaleCode || taxRelevantAddressChanged,
          locale: newLocaleCode || undefined,
          additional_data: input.additional_data,
        }
      }
    )

    const cart = refreshCartItemsWorkflow.runAsStep({
      input: refreshCartItemsInput,
    })

    const cartUpdated = createHook("cartUpdated", {
      cart,
      additional_data: input.additional_data,
    })

    releaseLockStep({
      key: input.id,
    })

    return new WorkflowResponse(void 0, {
      hooks: [validate, cartUpdated],
    })
  }
)
