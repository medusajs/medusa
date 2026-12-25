import { CreateAddressDTO, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

const addressFieldsToCopy = [
  "customer_id",
  "company",
  "first_name",
  "last_name",
  "address_1",
  "address_2",
  "city",
  "country_code",
  "province",
  "postal_code",
  "phone",
  "metadata",
] as const

/**
 * Returns the data to create a new address with the fields of an existing cart
 * address, so that two carts, or two addresses of a cart, never share a record.
 */
export async function copyCartAddress(
  id: string,
  container: MedusaContainer
): Promise<CreateAddressDTO> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [address],
  } = await query.graph(
    {
      entity: "address",
      fields: [...addressFieldsToCopy],
      filters: { id },
    },
    { throwIfKeyNotFound: true }
  )

  return Object.fromEntries(
    addressFieldsToCopy.map((field) => [field, address[field]])
  )
}
