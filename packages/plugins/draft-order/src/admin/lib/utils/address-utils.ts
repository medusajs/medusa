import { getCountryDisplayName } from "@medusajs/dashboard/lib"
import { HttpTypes } from "@medusajs/types"

export function isSameAddress(
  a?: HttpTypes.AdminOrderAddress | null,
  b?: HttpTypes.AdminOrderAddress | null
) {
  if (!a || !b) {
    return false
  }

  return (
    a.first_name === b.first_name &&
    a.last_name === b.last_name &&
    a.address_1 === b.address_1 &&
    a.address_2 === b.address_2 &&
    a.city === b.city &&
    a.postal_code === b.postal_code &&
    a.province === b.province &&
    a.country_code === b.country_code &&
    a.phone === b.phone &&
    a.company === b.company
  )
}

export function getFormattedAddress(
  address?: HttpTypes.AdminOrderAddress | HttpTypes.AdminCustomerAddress | null
) {
  if (!address) {
    return []
  }

  const {
    first_name,
    last_name,
    company,
    address_1,
    address_2,
    city,
    postal_code,
    province,
    country_code,
  } = address

  const country = "country" in address ? address.country : null

  const name = [first_name, last_name].filter(Boolean).join(" ")

  const formattedAddress: string[] = []

  if (name) {
    formattedAddress.push(name)
  }

  if (company) {
    formattedAddress.push(company)
  }

  if (address_1) {
    formattedAddress.push(address_1)
  }

  if (address_2) {
    formattedAddress.push(address_2)
  }

  const cityProvincePostal = [city, province, postal_code]
    .filter(Boolean)
    .join(" ")

  if (cityProvincePostal) {
    formattedAddress.push(cityProvincePostal)
  }

  const countryCode = country?.iso_2 ?? country_code

  if (countryCode) {
    formattedAddress.push(getCountryDisplayName(countryCode))
  }

  return formattedAddress
}
