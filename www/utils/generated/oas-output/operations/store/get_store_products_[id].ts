/**
 * @oas [get] /store/products/{id}
 * operationId: GetProductsId
 * summary: Get a Product
 * description: |
 *   Retrieve a product by its ID. You can expand the product's relations or select the fields that should be returned.
 * 
 *   You can retrieve the content of the product translated to a specific locale either by passing the `locale` query parameter or by setting the `x-medusa-locale` header to the desired locale code in BCP 47 format. If you don't pass a locale, and your store has a default locale, the default locale will be used.
 * 
 *   With localization, the product's content like title and description will be in the specified locale if a translation is available,  and fallback to the original content otherwise. Learn more in the [Localization](#localization) section.
 * x-authenticated: false
 * externalDocs:
 *   url: https://docs.medusajs.com/resources/storefront-development/products/price
 *   description: "Storefront guide: How to retrieve a product variants' prices."
 * parameters:
 *   - name: id
 *     in: path
 *     description: The product's ID.
 *     required: true
 *     schema:
 *       type: string
 *   - name: x-publishable-api-key
 *     in: header
 *     description: Publishable API Key created in the Medusa Admin.
 *     required: true
 *     schema:
 *       type: string
 *       externalDocs:
 *         url: https://docs.medusajs.com/api/store#publishable-api-key
 *   - name: x-medusa-locale
 *     in: header
 *     description: The locale in BCP 47 format to retrieve localized content.
 *     required: false
 *     schema:
 *       type: string
 *       example: en-US
 *       externalDocs:
 *         url: https://docs.medusajs.com/resources/commerce-modules/translation/storefront
 *         description: Learn more in the Serve Translations in Storefront guide.
 *   - name: fields
 *     in: query
 *     description: Comma-separated fields that should be included in the returned data. if a field is prefixed with `+` it will be added to the default fields, using `-` will remove it from the default
 *       fields. without prefix it will replace the entire default fields.
 *     required: false
 *     schema:
 *       type: string
 *       title: fields
 *       description: Comma-separated fields that should be included in the returned data. if a field is prefixed with `+` it will be added to the default fields, using `-` will remove it from the default
 *         fields. without prefix it will replace the entire default fields.
 *       externalDocs:
 *         url: "#select-fields-and-relations"
 *   - name: region_id
 *     in: query
 *     description: The ID of the region the product is being viewed from. This is required if you're retrieving product variant prices with taxes.
 *     required: false
 *     schema:
 *       type: string
 *       title: region_id
 *       description: The ID of the region the product is being viewed from. This is required if you're retrieving product variant prices with taxes.
 *       externalDocs:
 *         url: https://docs.medusajs.com/resources/storefront-development/products/price/examples/tax-price
 *         description: "Storefront guide: How to show product variants' prices with taxes."
 *   - name: country_code
 *     in: query
 *     description: The country code the product is being viewed from. This is required if you're retrieving product variant prices with taxes.
 *     required: false
 *     schema:
 *       type: string
 *       title: country_code
 *       description: The country code the product is being viewed from. This is required if you're retrieving product variant prices with taxes.
 *   - name: province
 *     in: query
 *     description: The lower-case ISO 3166-2 province code the product is being viewed from. This is useful to narrow down the tax context when calculating product variant prices with taxes.
 *     required: false
 *     schema:
 *       type: string
 *       title: province
 *       description: The lower-case ISO 3166-2 province code the product is being viewed from. This is useful to narrow down the tax context when calculating product variant prices with taxes.
 *       example: us-ca
 *       externalDocs:
 *         url: https://en.wikipedia.org/wiki/ISO_3166-2
 *         description: Learn more about ISO 3166-2
 *   - name: cart_id
 *     in: query
 *     description: The ID of the customer's cart. If set, the cart's region and shipping address's country code and province are used instead of the `region_id`, `country_code`, and `province` properties.
 *     required: false
 *     schema:
 *       type: string
 *       title: cart_id
 *       description: The ID of the customer's cart. If set, the cart's region and shipping address's country code and province are used instead of the `region_id`, `country_code`, and `province` properties.
 *   - name: locale
 *     in: query
 *     description: The locale in BCP 47 format to retrieve localized content.
 *     required: false
 *     schema:
 *       type: string
 *       example: en-US
 *       externalDocs:
 *         url: https://docs.medusajs.com/resources/commerce-modules/translation/storefront
 *         description: Learn more in the Serve Translations in Storefront guide.
 * x-codeSamples:
 *   - lang: JavaScript
 *     label: JS SDK
 *     source: |-
 *       import Medusa from "@medusajs/js-sdk"
 * 
 *       let MEDUSA_BACKEND_URL = "http://localhost:9000"
 * 
 *       if (process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL) {
 *         MEDUSA_BACKEND_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
 *       }
 * 
 *       export const sdk = new Medusa({
 *         baseUrl: MEDUSA_BACKEND_URL,
 *         debug: process.env.NODE_ENV === "development",
 *         publishableKey: process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,
 *       })
 * 
 *       sdk.store.product.retrieve("prod_123")
 *       .then(({ product }) => {
 *         console.log(product)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/store/products/{id}' \
 *       -H 'x-publishable-api-key: {your_publishable_api_key}'
 * tags:
 *   - Products
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/StoreProductResponse"
 *   "400":
 *     $ref: "#/components/responses/400_error"
 *   "401":
 *     $ref: "#/components/responses/unauthorized"
 *   "404":
 *     $ref: "#/components/responses/not_found_error"
 *   "409":
 *     $ref: "#/components/responses/invalid_state_error"
 *   "422":
 *     $ref: "#/components/responses/invalid_request_error"
 *   "500":
 *     $ref: "#/components/responses/500_error"
 * x-allowed:
 *   - id
 *   - title
 *   - subtitle
 *   - description
 *   - handle
 *   - is_giftcard
 *   - discountable
 *   - thumbnail
 *   - collection_id
 *   - type_id
 *   - weight
 *   - length
 *   - height
 *   - width
 *   - hs_code
 *   - origin_country
 *   - mid_code
 *   - material
 *   - created_at
 *   - updated_at
 *   - type
 *   - collection
 *   - options
 *   - options.values
 *   - tags
 *   - images
 *   - variants
 *   - variants.options
 *   - metadata
 *   - categories
 *   - status
 *   - external_id
 *   - deleted_at
 *   - variants.calculated_price
 *   - variants.inventory_quantity
 *   - variants.manage_inventory
 *   - variants.allow_backorder
 *   - variants.images
 *   - variants.thumbnail
 *   - variants.options.option
 *   - variants.inventory_items
 *   - variants.inventory_items.inventory_item_id
 *   - variants.inventory_items.required_quantity
 *   - variants.inventory_items.inventory
 *   - variants.inventory_items.inventory.location_levels
 *   - variants.prices
 *   - variants.id
 *   - variants.title
 *   - variants.sku
 *   - variants.barcode
 *   - variants.ean
 *   - variants.upc
 *   - variants.hs_code
 *   - variants.origin_country
 *   - variants.mid_code
 *   - variants.material
 *   - variants.weight
 *   - variants.length
 *   - variants.height
 *   - variants.width
 *   - variants.created_at
 *   - variants.updated_at
 *   - variants.deleted_at
 *   - variants.options.id
 *   - variants.options.value
 *   - options.id
 *   - options.title
 *   - options.is_exclusive
 *   - options.values.id
 *   - options.values.value
 *   - options.values.rank
 *   - images.id
 *   - images.url
 *   - images.rank
 *   - type.id
 *   - type.value
 *   - type.created_at
 *   - type.updated_at
 *   - tags.id
 *   - tags.value
 *   - tags.created_at
 *   - tags.updated_at
 *   - collection.id
 *   - collection.title
 *   - collection.handle
 *   - collection.created_at
 *   - collection.updated_at
 *   - collection.deleted_at
 *   - collection.metadata
 * 
*/

