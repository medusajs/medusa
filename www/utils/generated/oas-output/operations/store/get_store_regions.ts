/**
 * @oas [get] /store/regions
 * operationId: GetRegions
 * summary: List Regions
 * description: Retrieve a list of regions. The regions can be filtered by fields such as `id`. The regions can also be sorted or paginated.
 * x-authenticated: false
 * externalDocs:
 *   url: https://docs.medusajs.com/resources/storefront-development/regions/list
 *   description: "Storefront guide: How to retrieve a list of regions."
 * parameters:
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
 *   - name: offset
 *     in: query
 *     description: The number of items to skip when retrieving a list.
 *     required: false
 *     schema:
 *       type: number
 *       title: offset
 *       description: The number of items to skip when retrieving a list.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: limit
 *     in: query
 *     description: Limit the number of items returned in the list.
 *     required: false
 *     schema:
 *       type: number
 *       title: limit
 *       description: Limit the number of items returned in the list.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: order
 *     in: query
 *     description: The field to sort the data by. By default, the sort order is ascending. To change the order to descending, prefix the field name with `-`.
 *     required: false
 *     schema:
 *       type: string
 *       title: order
 *       description: The field to sort the data by. By default, the sort order is ascending. To change the order to descending, prefix the field name with `-`.
 *   - name: q
 *     in: query
 *     description: Search term to filter the region's searchable properties.
 *     required: false
 *     schema:
 *       type: string
 *       title: q
 *       description: Search term to filter the region's searchable properties.
 *   - name: id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: id
 *           description: Filter by a region's ID.
 *         - type: array
 *           description: Filter by region IDs.
 *           items:
 *             type: string
 *             title: id
 *             description: A region's ID.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: id
 *           description: Filter by conditions on the region's ID.
 *   - name: name
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: name
 *           description: Filter by a region name.
 *         - type: array
 *           description: Filter by region names.
 *           items:
 *             type: string
 *             title: name
 *             description: A region's name.
 *   - name: currency_code
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: currency_code
 *           description: Filter by a currency code to retrieve regions that use that code.
 *         - type: array
 *           description: Filter by currency codes to retrieve regions that use one of these codes.
 *           items:
 *             type: string
 *             title: currency_code
 *             description: A currency code.
 *   - name: $and
 *     in: query
 *     description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *     required: false
 *     schema:
 *       type: array
 *       description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *       items:
 *         type: object
 *       title: $and
 *   - name: $or
 *     in: query
 *     description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *     required: false
 *     schema:
 *       type: array
 *       description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *       items:
 *         type: object
 *       title: $or
 *   - name: with_deleted
 *     in: query
 *     description: Whether to include deleted records in the result.
 *     required: false
 *     schema:
 *       type: boolean
 *       title: with_deleted
 *       description: Whether to include deleted records in the result.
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
 *       sdk.store.region.list()
 *       .then(({ regions, count, limit, offset }) => {
 *         console.log(regions)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/store/regions' \
 *       -H 'x-publishable-api-key: {your_publishable_api_key}'
 * tags:
 *   - Regions
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           allOf:
 *             - type: object
 *               description: The paginated list of regions.
 *               required:
 *                 - limit
 *                 - offset
 *                 - count
 *               properties:
 *                 limit:
 *                   type: number
 *                   title: limit
 *                   description: The maximum number of items returned.
 *                 offset:
 *                   type: number
 *                   title: offset
 *                   description: The number of items skipped before retrieving the returned items.
 *                 count:
 *                   type: number
 *                   title: count
 *                   description: The total number of items.
 *             - type: object
 *               description: The paginated list of regions.
 *               required:
 *                 - regions
 *               properties:
 *                 regions:
 *                   type: array
 *                   description: The list of regions.
 *                   items:
 *                     $ref: "#/components/schemas/StoreRegion"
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
 *   - name
 *   - currency_code
 *   - created_at
 *   - updated_at
 *   - deleted_at
 *   - metadata
 *   - countries
 *   - countries.id
 *   - countries.iso_2
 *   - countries.iso_3
 *   - countries.num_code
 *   - countries.name
 *   - countries.display_name
 *   - payment_providers
 *   - payment_providers.id
 *   - payment_providers.is_enabled
 * 
*/

