import { BaseFilterable, OperatorMap } from "../../dal"
import { BigNumberInput, BigNumberValue } from "../../totals"
import { PriceListDTO } from "./price-list"
import { FilterablePriceRuleProps, PriceRuleDTO } from "./price-rule"
import { PriceSetDTO } from "./price-set"

/**
 * @interface
 *
 * A price's data.
 */
export interface PriceDTO {
  /**
   * The ID of a price.
   */
  id: string
  /**
   * The title of the price.
   */
  title?: string
  /**
   * The currency code of this price. It's always lowercase, such as `usd`. To compare it with your own data, normalize your value with `normalizeCurrencyCode` from `@medusajs/framework/utils`.
   */
  currency_code?: string
  /**
   * The price of this price.
   */
  amount?: BigNumberValue
  /**
   * The minimum quantity required to be purchased for this price to be applied.
   */
  min_quantity?: BigNumberValue
  /**
   * The maximum quantity required to be purchased for this price to be applied.
   */
  max_quantity?: BigNumberValue
  /**
   * The price set associated with the price.
   *
   * @expandable
   */
  price_set?: PriceSetDTO
  /**
   * The price list associated with the price.
   *
   * @expandable
   */
  price_list?: PriceListDTO
  /**
   * The ID of the associated price set.
   */
  price_set_id?: string
  /**
   * The price rules associated with the price.
   *
   * @expandable
   */
  price_rules?: PriceRuleDTO[]
  /**
   * When the price was created.
   */
  created_at: Date
  /**
   * When the price was updated.
   */
  updated_at: Date
  /**
   * When the price was deleted.
   */
  deleted_at: null | Date
}

export interface UpdatePriceDTO {
  id: string
  title?: string
  price_set?: PriceSetDTO
  /**
   * The code of the currency to associate with the price. It's normalized to lowercase when stored. For example, `EUR` is stored as `eur`.
   */
  currency_code?: string | null
  /**
   * The amount of this price.
   */
  amount?: BigNumberInput
  /**
   * The minimum quantity required to be purchased for this price to be applied.
   */
  min_quantity?: BigNumberInput
  /**
   * The maximum quantity required to be purchased for this price to be applied.
   */
  max_quantity?: BigNumberInput
}

export interface CreatePriceDTO {
  title?: string
  price_set?: PriceSetDTO | string
  price_set_id: string
  price_list?: PriceListDTO | string
  rules_count?: number
  /**
   * The currency code of this price. It's normalized to lowercase when stored. For example, `EUR` is stored as `eur`.
   */
  currency_code: string
  /**
   * The amount of this price.
   */
  amount: BigNumberInput
  /**
   * The minimum quantity required to be purchased for this price to be applied.
   */
  min_quantity?: BigNumberInput | null
  /**
   * The maximum quantity required to be purchased for this price to be applied.
   */
  max_quantity?: BigNumberInput | null
}

/**
 * @interface
 *
 * Filters to apply on prices.
 */
export interface FilterablePriceProps extends BaseFilterable<FilterablePriceProps> {
  /**
   * The IDs to filter the prices by.
   */
  id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Currency codes to filter price by.
   */
  currency_code?: string | string[]
  /**
   * The IDs to filter the price's associated price set.
   */
  price_set_id?: string[]
  /**
   * The IDs to filter the price's associated price list.
   */
  price_list_id?: string[]
  /**
   * Filters to apply on the price's rules. A price is returned if any of its
   * rules matches them.
   */
  price_rules?: FilterablePriceRuleProps
}
