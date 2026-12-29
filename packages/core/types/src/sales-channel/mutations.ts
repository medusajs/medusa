import { FilterableSalesChannelProps } from "./common"
import { MetadataType } from "../common"

/**
 * The sales channel to be created.
 */
export interface CreateSalesChannelDTO {
  /**
   * The name of the sales channel.
   */
  name: string

  /**
   * The description of the sales channel.
   */
  description?: string | null

  /**
   * Whether the sales channel is disabled.
   */
  is_disabled?: boolean
}

/**
 * The attributes to update in the sales channel.
 */
export interface UpdateSalesChannelDTO {
  /**
   * The name of the sales channel.
   */
  name?: string

  /**
   * The description of the sales channel.
   */
  description?: string | null

  /**
   * Whether the sales channel is disabled.
   */
  is_disabled?: boolean
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The attributes in the sales channel to be created or updated.
 */
export interface UpsertSalesChannelDTO {
  /**
   * The ID of the sales channel.
   */
  id?: string

  /**
   * The name of the sales channel. Required
   * when creating a sales channel.
   */
  name?: string

  /**
   * The description of the sales channel.
   */
  description?: string | null

  /**
   * Whether the sales channel is disabled.
   */
  is_disabled?: boolean
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The attributes to update in the sales channel with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateSalesChannelWithIdDTO extends UpdateSalesChannelDTO {
  /**
   * The ID of the sales channel to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the sales channels matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateSalesChannelWithSelectorDTO {
  /**
   * The filters specifying which sales channels to update.
   *
   * @since 2.25.8
   */
  selector: FilterableSalesChannelProps

  /**
   * The attributes to update in the sales channels.
   *
   * @since 2.25.8
   */
  data: UpdateSalesChannelDTO
}
