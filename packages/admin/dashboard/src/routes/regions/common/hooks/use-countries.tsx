import { RegionCountryDTO } from "@medusajs/types"
import {
  StaticCountry,
  getCountryDisplayName,
} from "../../../../lib/data/countries"
import { jsonResponse } from "../../../../lib/json-response"

const acceptedOrderKeys = ["name", "iso_2"]

/**
 * Since countries cannot be retrieved from the API, we need to create a hook
 * that can be used to filter and sort the static list of countries.
 */
export const useCountries = ({
  countries,
  q,
  order = "name",
  limit,
  offset = 0,
}: {
  countries: StaticCountry[]
  limit: number
  offset?: number
  order?: string
  q?: string
}) => {
  const data = countries.slice(offset, offset + limit)

  if (order) {
    const direction = order.startsWith("-") ? -1 : 1
    const key = order.replace("-", "")

    if (!acceptedOrderKeys.includes(key)) {
      console.log(`The key ${key} is not a valid order key`)
      throw jsonResponse(`The key ${key} is not a valid order key`, 500)
    }

    const sortKey = key as keyof RegionCountryDTO

    data.sort((a, b) => {
      if (a[sortKey] === null && b[sortKey] === null) {
        return 0
      }
      if (a[sortKey] === null) {
        return direction
      }
      if (b[sortKey] === null) {
        return -direction
      }
      return a[sortKey]! > b[sortKey]! ? direction : -direction
    })
  }

  if (q) {
    const query = q.toLowerCase()
    const results = countries.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.iso_2.toLowerCase().includes(query) ||
        getCountryDisplayName(c).toLowerCase().includes(query)
    )
    return {
      countries: results,
      count: results.length,
    }
  }

  return {
    countries: data,
    count: countries.length,
  }
}
