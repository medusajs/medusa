import {
  FilterableViewConfigurationProps,
  LayoutConfigurationData,
} from "./common"

/**
 * The view configuration to be created.
 */
export interface CreateViewConfigurationDTO {
  /**
   * The entity this configuration is for.
   */
  entity: string

  /**
   * The name of the configuration. Required unless creating a system default.
   */
  name?: string

  /**
   * The user ID this configuration belongs to. Can be null for system defaults.
   */
  user_id?: string | null

  /**
   * Whether this is a system default configuration.
   */
  is_system_default?: boolean

  /**
   * The configuration data.
   */
  configuration: {
    /**
     * The visible columns.
     */
    visible_columns: string[]

    /**
     * The column order.
     */
    column_order: string[]

    /**
     * The column widths.
     */
    column_widths?: Record<string, number>

    /**
     * The filters to apply.
     */
    filters?: Record<string, any>

    /**
     * The sorting configuration.
     */
    sorting?: { id: string; desc: boolean } | null

    /**
     * The search string.
     */
    search?: string
  }
}

/**
 * The attributes to update in the view configuration.
 */
export interface UpdateViewConfigurationDTO {
  /**
   * The name of the configuration.
   */
  name?: string

  /**
   * The configuration data.
   */
  configuration?: {
    /**
     * The visible columns.
     */
    visible_columns?: string[]

    /**
     * The column order.
     */
    column_order?: string[]

    /**
     * The column widths.
     */
    column_widths?: Record<string, number>

    /**
     * The filters to apply.
     */
    filters?: Record<string, any>

    /**
     * The sorting configuration.
     */
    sorting?: { id: string; desc: boolean } | null

    /**
     * The search string.
     */
    search?: string
  }
}

/**
 * The layout configuration to be created.
 */
export interface CreateLayoutConfigurationDTO {
  /**
   * The zone (page) this configuration is for, e.g. "product.details".
   */
  zone: string

  /**
   * The user ID this configuration belongs to. Null for the system default.
   */
  user_id?: string | null

  /**
   * Whether this is the system default configuration for the zone.
   */
  is_system_default?: boolean

  /**
   * The layout configuration data.
   */
  configuration: LayoutConfigurationData
}

/**
 * The attributes to update in a layout configuration.
 */
export interface UpdateLayoutConfigurationDTO {
  /**
   * The layout configuration data.
   */
  configuration?: LayoutConfigurationData
}

/**
 * The user preference to be created.
 */
export interface CreateUserPreferenceDTO {
  /**
   * The user ID.
   */
  user_id: string

  /**
   * The preference key.
   */
  key: string

  /**
   * The preference value.
   */
  value: any
}

/**
 * The attributes to update in the user preference.
 */
export interface UpdateUserPreferenceDTO {
  /**
   * The preference value.
   */
  value: any
}

/**
 * The property label to be created.
 */
export interface CreatePropertyLabelDTO {
  /**
   * The entity this label applies to (e.g., "Order", "Product").
   */
  entity: string

  /**
   * The property path (e.g., "display_id", "customer.email").
   */
  property: string

  /**
   * Custom display name for the property.
   */
  label: string

  /**
   * Optional description providing context about the property.
   */
  description?: string
}

/**
 * The property label to be upserted (created or updated).
 */
export interface UpsertPropertyLabelDTO {
  /**
   * The ID of the property label to update.
   */
  id?: string
  /**
   * The entity this label applies to (e.g., "Order", "Product").
   */
  entity?: string

  /**
   * The property path (e.g., "display_id", "customer.email").
   */
  property?: string

  /**
   * Custom display name for the property.
   */
  label?: string

  /**
   * Optional description providing context about the property.
   */
  description?: string
}

/**
 * The attributes to update in the property label.
 */
export interface UpdatePropertyLabelDTO {
  /**
   * The ID of the property label to update.
   */
  id?: string

  /**
   * Custom display name for the property.
   */
  label?: string

  /**
   * Optional description providing context about the property.
   */
  description?: string | null
}

/**
 * The attributes to update in the view configuration with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateViewConfigurationWithIdDTO extends UpdateViewConfigurationDTO {
  /**
   * The ID of the view configuration to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the view configurations matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateViewConfigurationWithSelectorDTO {
  /**
   * The filters specifying which view configurations to update.
   *
   * @since 2.25.8
   */
  selector: FilterableViewConfigurationProps

  /**
   * The attributes to update in the view configurations.
   *
   * @since 2.25.8
   */
  data: UpdateViewConfigurationDTO
}
