import { FilterableShippingOptionTypeProps } from "../common"

/**
 * The shipping option type to be created.
 */
export interface CreateShippingOptionTypeDTO {
  /**
   * The label of the shipping option type.
   */
  label: string

  /**
   * The description of the shipping option type.
   */
  description?: string

  /**
   * The code of the shipping option type.
   */
  code: string
}

/**
 * The attributes to update in the shipping option type.
 */
export interface UpdateShippingOptionTypeDTO
  extends Partial<CreateShippingOptionTypeDTO> {
  /**
   * The ID of the shipping option type.
   */
  id?: string
}

/**
 * A shipping option type to be created or updated.
 */
export interface UpsertShippingOptionTypeDTO extends UpdateShippingOptionTypeDTO {}

/**
 * The attributes to update in the shipping option type with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateShippingOptionTypeWithIdDTO extends UpdateShippingOptionTypeDTO {
  /**
   * The ID of the shipping option type to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the shipping option types matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateShippingOptionTypeWithSelectorDTO {
  /**
   * The filters specifying which shipping option types to update.
   *
   * @since 2.25.8
   */
  selector: FilterableShippingOptionTypeProps

  /**
   * The attributes to update in the shipping option types.
   *
   * @since 2.25.8
   */
  data: UpdateShippingOptionTypeDTO
}
