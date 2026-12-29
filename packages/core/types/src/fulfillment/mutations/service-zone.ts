import { FilterableServiceZoneProps } from "../common"
import {
  CreateCityGeoZoneDTO,
  CreateCountryGeoZoneDTO,
  CreateProvinceGeoZoneDTO,
  CreateZipGeoZoneDTO,
  UpdateCityGeoZoneDTO,
  UpdateCountryGeoZoneDTO,
  UpdateProvinceGeoZoneDTO,
  UpdateZipGeoZoneDTO,
} from "./geo-zone"

/**
 * The service zone to be created.
 */
export interface CreateServiceZoneDTO {
  /**
   * The name of the service zone.
   */
  name: string

  /**
   * The associated fulfillment set's ID.
   */
  fulfillment_set_id: string

  /**
   * The geo zones associated with the service zone.
   */
  geo_zones?: (
    | Omit<CreateCountryGeoZoneDTO, "service_zone_id">
    | Omit<CreateProvinceGeoZoneDTO, "service_zone_id">
    | Omit<CreateCityGeoZoneDTO, "service_zone_id">
    | Omit<CreateZipGeoZoneDTO, "service_zone_id">
  )[]
}

/**
 * The attributes to update in the service zone.
 */
export interface UpdateServiceZoneDTO {
  /**
   * The ID of the service zone.
   */
  id?: string

  /**
   * The name of the service zone.
   */
  name?: string | null

  /**
   * The geo zones associated with the service zone.
   */
  geo_zones?: (
    | Omit<CreateCountryGeoZoneDTO, "service_zone_id">
    | Omit<CreateProvinceGeoZoneDTO, "service_zone_id">
    | Omit<CreateCityGeoZoneDTO, "service_zone_id">
    | Omit<CreateZipGeoZoneDTO, "service_zone_id">
    | UpdateCountryGeoZoneDTO
    | UpdateProvinceGeoZoneDTO
    | UpdateCityGeoZoneDTO
    | UpdateZipGeoZoneDTO
    | {
        /**
         * The ID of the geo zone.
         */
        id: string
      }
  )[]
}

/**
 * A service zone to be created or updated.
 */
export interface UpsertServiceZoneDTO extends UpdateServiceZoneDTO {}

/**
 * The attributes to update in the service zone with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateServiceZoneWithIdDTO extends UpdateServiceZoneDTO {
  /**
   * The ID of the service zone to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the service zones matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateServiceZoneWithSelectorDTO {
  /**
   * The filters specifying which service zones to update.
   *
   * @since 2.25.8
   */
  selector: FilterableServiceZoneProps

  /**
   * The attributes to update in the service zones.
   *
   * @since 2.25.8
   */
  data: UpdateServiceZoneDTO
}
