import { BaseFilterable, OperatorMap } from "../../dal"

/**
 * @interface
 *
 * A price preference's data.
 */
export interface PricePreferenceDTO {
  /**
   * The ID of a price preference.
   */
  id: string
  /**
   * The rule attribute for the preference
   */
  attribute: string | null
  /**
   * The rule value for the preference
   */
  value: string | null
  /**
   * Flag specifying whether prices for the specified rule are tax inclusive.
   */
  is_tax_inclusive: boolean
  /**
   * When the price preference was created.
   */
  created_at: Date
  /**
   * When the price preference was updated.
   */
  updated_at: Date
  /**
   * When the price preference was deleted.
   */
  deleted_at: null | Date
}

export interface UpsertPricePreferenceDTO extends UpdatePricePreferenceDTO {
  /**
   * The ID of a price preference.
   */
  id?: string
}

export interface UpdatePricePreferenceDTO {
  /**
   * The rule attribute for the preference
   */
  attribute?: string | null
  /**
   * The rule value for the preference
   */
  value?: string | null
  /**
   * Flag specifying whether prices for the specified rule are tax inclusive.
   */
  is_tax_inclusive?: boolean
}

export interface CreatePricePreferenceDTO {
  /**
   * The rule attribute for the preference
   */
  attribute?: string
  /**
   * The rule value for the preference
   */
  value?: string
  /**
   * Flag specifying whether prices for the specified rule are tax inclusive.
   */
  is_tax_inclusive?: boolean
}

/**
 * @interface
 *
 * Filters to apply on prices.
 */
export interface FilterablePricePreferenceProps extends BaseFilterable<FilterablePricePreferenceProps> {
  /**
   * The IDs to filter the price preferences by.
   */
  id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Attributes to filter price preferences by.
   */
  attribute?: string | string[] | OperatorMap<string | string[]>
  /**
   * Values to filter price preferences by.
   */
  value?: string | string[] | OperatorMap<string | string[]>
}

/**
 * The attributes to update in the price preference with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdatePricePreferenceWithIdDTO extends UpdatePricePreferenceDTO {
  /**
   * The ID of the price preference to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the price preferences matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdatePricePreferenceWithSelectorDTO {
  /**
   * The filters specifying which price preferences to update.
   *
   * @since 2.25.8
   */
  selector: FilterablePricePreferenceProps

  /**
   * The attributes to update in the price preferences.
   *
   * @since 2.25.8
   */
  data: UpdatePricePreferenceDTO
}
