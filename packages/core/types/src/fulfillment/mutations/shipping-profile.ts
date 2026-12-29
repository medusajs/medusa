import { FilterableShippingProfileProps } from "../common"

/**
 * The shipping profile to be created.
 */
export interface CreateShippingProfileDTO {
  /**
   * The name of the shipping profile.
   */
  name: string

  /**
   * The type of the shipping profile.
   */
  type: string

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown> | null
}

/**
 * The attributes to update in the shipping profile.
 */
export interface UpdateShippingProfileDTO {
  /**
   * The name of the shipping profile.
   */
  name?: string

  /**
   * The type of the shipping profile.
   */
  type?: string

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown> | null
}

/**
 * The attributes to update in the shipping profile.
 */
export interface UpsertShippingProfileDTO extends UpdateShippingProfileDTO {
  id?: string
}

/**
 * The attributes to update in the shipping profile with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateShippingProfileWithIdDTO extends UpdateShippingProfileDTO {
  /**
   * The ID of the shipping profile to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the shipping profiles matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateShippingProfileWithSelectorDTO {
  /**
   * The filters specifying which shipping profiles to update.
   *
   * @since 2.25.8
   */
  selector: FilterableShippingProfileProps

  /**
   * The attributes to update in the shipping profiles.
   *
   * @since 2.25.8
   */
  data: UpdateShippingProfileDTO
}
