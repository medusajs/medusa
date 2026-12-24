/**
 * @oas [get] /store/products
 * operationId: GetProducts
 * summary: List Products
 * description: |
 *   Retrieve a list of products. The products can be filtered by fields such as `id`. The products can also be sorted or paginated.
 * 
 *   You can retrieve the content of the products translated to a specific locale either by passing the `locale` query parameter or by setting the `x-medusa-locale` header to the desired locale code in BCP 47 format. If you don't pass a locale, and your store has a default locale, the default locale will be used.
 * 
 *   With localization, the products' content like title and description will be in the specified locale if a translation is available,  and fallback to the original content otherwise. Learn more in the [Localization](#localization) section.
 * x-authenticated: false
 * externalDocs:
 *   url: https://docs.medusajs.com/resources/storefront-development/products/price
 *   description: "Storefront guide: How to retrieve a product variants' prices."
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
 *   - name: q
 *     in: query
 *     description: Search term to filter the product's searchable properties.
 *     required: false
 *     schema:
 *       type: string
 *       title: q
 *       description: Search term to filter the product's searchable properties.
 *   - name: id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: id
 *           description: Filter by a product ID.
 *         - type: array
 *           description: Filter by product IDs.
 *           items:
 *             type: string
 *             title: id
 *             description: A product ID.
 *   - name: title
 *     in: query
 *     description: Filter by product titles.
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: title
 *           description: Filter by a title.
 *         - type: array
 *           description: Filter by titles.
 *           items:
 *             type: string
 *             title: title
 *             description: A title.
 *   - name: handle
 *     in: query
 *     description: Filter by product handles.
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: handle
 *           description: Filter by a product handle.
 *         - type: array
 *           description: Filter by product handles.
 *           items:
 *             type: string
 *             title: handle
 *             description: A product handle.
 *   - name: is_giftcard
 *     in: query
 *     description: Whether the product is a gift card.
 *     required: false
 *     schema:
 *       type: boolean
 *       title: is_giftcard
 *       description: Whether the product is a gift card.
 *   - name: collection_id
 *     in: query
 *     description: Filter by a collection's ID to retrieve the products in it.
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: collection_id
 *           description: Filter by a collection's ID.
 *         - type: array
 *           description: Filter by collection IDs.
 *           items:
 *             type: string
 *             title: collection_id
 *             description: A collection's ID.
 *       description: Filter by a collection's ID to retrieve the products in it.
 *       externalDocs:
 *         url: https://docs.medusajs.com/resources/storefront-development/products/collections/products
 *         description: "Storefront guide: Retrieve a collection's products."
 *   - name: tag_id
 *     in: query
 *     description: Filter by a tag's ID to retrieve the products in it.
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: tag_id
 *           description: Filter by a product tag's ID.
 *         - type: array
 *           description: Filter by product tag IDs.
 *           items:
 *             type: string
 *             title: tag_id
 *             description: A product tag ID.
 *   - name: type_id
 *     in: query
 *     description: Filter by a type's ID to retrieve the products in it.
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: type_id
 *           description: Filter by a product type's ID.
 *         - type: array
 *           description: Filter by product type IDs.
 *           items:
 *             type: string
 *             title: type_id
 *             description: A product type ID.
 *   - name: created_at
 *     in: query
 *     description: Filter by the product's creation date.
 *     required: false
 *     schema:
 *       type: object
 *       description: Filter by the product's creation date.
 *       properties:
 *         $and:
 *           type: array
 *           description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *           title: $and
 *         $or:
 *           type: array
 *           description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *           title: $or
 *         $eq:
 *           oneOf:
 *             - type: string
 *               title: $eq
 *               description: Filter by an exact match.
 *             - type: array
 *               description: Filter by multiple exact matches.
 *               items:
 *                 type: string
 *                 title: $eq
 *                 description: An exact match.
 *         $ne:
 *           type: string
 *           title: $ne
 *           description: Filter by values not equal to this parameter.
 *         $in:
 *           type: array
 *           description: Filter by values in this array.
 *           items:
 *             type: string
 *             title: $in
 *             description: The value to match.
 *         $nin:
 *           type: array
 *           description: Filter by values not in this array.
 *           items:
 *             type: string
 *             title: $nin
 *             description: The value not to match.
 *         $not:
 *           oneOf:
 *             - type: string
 *               title: $not
 *               description: Filter by values not matching this parameter.
 *             - type: object
 *               description: Filter by values not matching the conditions in this parameter.
 *               properties:
 *                 $and:
 *                   type: array
 *                   description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                   title: $and
 *                 $or:
 *                   type: array
 *                   description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                   title: $or
 *                 $eq:
 *                   oneOf:
 *                     - type: string
 *                       title: $eq
 *                       description: Filter by an exact match.
 *                     - type: array
 *                       description: Filter by multiple exact matches.
 *                       items:
 *                         type: string
 *                         title: $eq
 *                         description: The value to match.
 *                 $ne:
 *                   type: string
 *                   title: $ne
 *                   description: Filter by values not matching this parameter.
 *                 $in:
 *                   type: array
 *                   description: Filter by values in this array.
 *                   items:
 *                     type: string
 *                     title: $in
 *                     description: The value to match.
 *                 $nin:
 *                   type: array
 *                   description: Filter by values not in this array.
 *                   items:
 *                     type: string
 *                     title: $nin
 *                     description: The value to not match
 *                 $not:
 *                   oneOf:
 *                     - type: string
 *                       title: $not
 *                       description: Filter by values not matching this parameter
 *                     - type: object
 *                       description: Filter by values not matching the conditions in this parameter.
 *                     - type: array
 *                       description: Filter by values not matching the values of this parameter.
 *                       items:
 *                         type: string
 *                         title: $not
 *                         description: The values to not match.
 *                 $gt:
 *                   type: string
 *                   title: $gt
 *                   description: Filter by values greater than this parameter. Useful for numbers and dates only.
 *                 $gte:
 *                   type: string
 *                   title: $gte
 *                   description: Filter by values greater than or equal to this parameter. Useful for numbers and dates only.
 *                 $lt:
 *                   type: string
 *                   title: $lt
 *                   description: Filter by values less than this parameter. Useful for numbers and dates only.
 *                 $lte:
 *                   type: string
 *                   title: $lte
 *                   description: Filter by values less than or equal to this parameter. Useful for numbers and dates only.
 *                 $like:
 *                   type: string
 *                   title: $like
 *                   description: Apply a `like` filter. Useful for strings only.
 *                 $re:
 *                   type: string
 *                   title: $re
 *                   description: Apply a regex filter. Useful for strings only.
 *                 $ilike:
 *                   type: string
 *                   title: $ilike
 *                   description: Apply a case-insensitive `like` filter. Useful for strings only.
 *                 $fulltext:
 *                   type: string
 *                   title: $fulltext
 *                   description: Filter to apply on full-text properties.
 *                 $overlap:
 *                   type: array
 *                   description: Filter arrays that have overlapping values with this parameter.
 *                   items:
 *                     type: string
 *                     title: $overlap
 *                     description: The value to match.
 *                 $contains:
 *                   type: array
 *                   description: Filter arrays that contain some of the values of this parameter.
 *                   items:
 *                     type: string
 *                     title: $contains
 *                     description: The values to match.
 *                 $contained:
 *                   type: array
 *                   description: Filter arrays that contain all values of this parameter.
 *                   items:
 *                     type: string
 *                     title: $contained
 *                     description: The values to match.
 *                 $exists:
 *                   type: boolean
 *                   title: $exists
 *                   description: Filter by whether a value for this parameter exists (not `null`).
 *             - type: array
 *               description: Filter by values not matching those in this parameter.
 *               items:
 *                 type: string
 *                 title: $not
 *                 description: The values to not match.
 *         $gt:
 *           type: string
 *           title: $gt
 *           description: Filter by values greater than this parameter. Useful for numbers and dates only.
 *         $gte:
 *           type: string
 *           title: $gte
 *           description: Filter by values greater than or equal to this parameter. Useful for numbers and dates only.
 *         $lt:
 *           type: string
 *           title: $lt
 *           description: Filter by values less than this parameter. Useful for numbers and dates only.
 *         $lte:
 *           type: string
 *           title: $lte
 *           description: Filter by values less than or equal to this parameter. Useful for numbers and dates only.
 *         $like:
 *           type: string
 *           title: $like
 *           description: Apply a `like` filter. Useful for strings only.
 *         $re:
 *           type: string
 *           title: $re
 *           description: Apply a regex filter. Useful for strings only.
 *         $ilike:
 *           type: string
 *           title: $ilike
 *           description: Apply a case-insensitive `like` filter. Useful for strings only.
 *         $fulltext:
 *           type: string
 *           title: $fulltext
 *           description: Filter to apply on full-text properties.
 *         $overlap:
 *           type: array
 *           description: Filter arrays that have overlapping values with this parameter.
 *           items:
 *             type: string
 *             title: $overlap
 *             description: The values to match.
 *         $contains:
 *           type: array
 *           description: Filter arrays that contain some of the values of this parameter.
 *           items:
 *             type: string
 *             title: $contains
 *             description: The values to match.
 *         $contained:
 *           type: array
 *           description: Filter arrays that contain all values of this parameter.
 *           items:
 *             type: string
 *             title: $contained
 *             description: The values to match.
 *         $exists:
 *           type: boolean
 *           title: $exists
 *           description: Filter by whether a value for this parameter exists (not `null`).
 *       title: created_at
 *   - name: updated_at
 *     in: query
 *     description: Filter by the product's update date.
 *     required: false
 *     schema:
 *       type: object
 *       description: Filter by the product's update date.
 *       properties:
 *         $and:
 *           type: array
 *           description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *           title: $and
 *         $or:
 *           type: array
 *           description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *           title: $or
 *         $eq:
 *           oneOf:
 *             - type: string
 *               title: $eq
 *               description: Filter by an exact match.
 *             - type: array
 *               description: Filter by multiple exact matches.
 *               items:
 *                 type: string
 *                 title: $eq
 *                 description: An exact match.
 *         $ne:
 *           type: string
 *           title: $ne
 *           description: Filter by values not equal to this parameter.
 *         $in:
 *           type: array
 *           description: Filter by values in this array.
 *           items:
 *             type: string
 *             title: $in
 *             description: The value to match.
 *         $nin:
 *           type: array
 *           description: Filter by values not in this array.
 *           items:
 *             type: string
 *             title: $nin
 *             description: The value not to match.
 *         $not:
 *           oneOf:
 *             - type: string
 *               title: $not
 *               description: Filter by values not matching this parameter.
 *             - type: object
 *               description: Filter by values not matching the conditions in this parameter.
 *               properties:
 *                 $and:
 *                   type: array
 *                   description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                   title: $and
 *                 $or:
 *                   type: array
 *                   description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                   title: $or
 *                 $eq:
 *                   oneOf:
 *                     - type: string
 *                       title: $eq
 *                       description: Filter by an exact match.
 *                     - type: array
 *                       description: Filter by multiple exact matches.
 *                       items:
 *                         type: string
 *                         title: $eq
 *                         description: The value to match.
 *                 $ne:
 *                   type: string
 *                   title: $ne
 *                   description: Filter by values not matching this parameter.
 *                 $in:
 *                   type: array
 *                   description: Filter by values in this array.
 *                   items:
 *                     type: string
 *                     title: $in
 *                     description: The value to match.
 *                 $nin:
 *                   type: array
 *                   description: Filter by values not in this array.
 *                   items:
 *                     type: string
 *                     title: $nin
 *                     description: The value to not match
 *                 $not:
 *                   oneOf:
 *                     - type: string
 *                       title: $not
 *                       description: Filter by values not matching this parameter
 *                     - type: object
 *                       description: Filter by values not matching the conditions in this parameter.
 *                     - type: array
 *                       description: Filter by values not matching the values of this parameter.
 *                       items:
 *                         type: string
 *                         title: $not
 *                         description: The values to not match.
 *                 $gt:
 *                   type: string
 *                   title: $gt
 *                   description: Filter by values greater than this parameter. Useful for numbers and dates only.
 *                 $gte:
 *                   type: string
 *                   title: $gte
 *                   description: Filter by values greater than or equal to this parameter. Useful for numbers and dates only.
 *                 $lt:
 *                   type: string
 *                   title: $lt
 *                   description: Filter by values less than this parameter. Useful for numbers and dates only.
 *                 $lte:
 *                   type: string
 *                   title: $lte
 *                   description: Filter by values less than or equal to this parameter. Useful for numbers and dates only.
 *                 $like:
 *                   type: string
 *                   title: $like
 *                   description: Apply a `like` filter. Useful for strings only.
 *                 $re:
 *                   type: string
 *                   title: $re
 *                   description: Apply a regex filter. Useful for strings only.
 *                 $ilike:
 *                   type: string
 *                   title: $ilike
 *                   description: Apply a case-insensitive `like` filter. Useful for strings only.
 *                 $fulltext:
 *                   type: string
 *                   title: $fulltext
 *                   description: Filter to apply on full-text properties.
 *                 $overlap:
 *                   type: array
 *                   description: Filter arrays that have overlapping values with this parameter.
 *                   items:
 *                     type: string
 *                     title: $overlap
 *                     description: The value to match.
 *                 $contains:
 *                   type: array
 *                   description: Filter arrays that contain some of the values of this parameter.
 *                   items:
 *                     type: string
 *                     title: $contains
 *                     description: The values to match.
 *                 $contained:
 *                   type: array
 *                   description: Filter arrays that contain all values of this parameter.
 *                   items:
 *                     type: string
 *                     title: $contained
 *                     description: The values to match.
 *                 $exists:
 *                   type: boolean
 *                   title: $exists
 *                   description: Filter by whether a value for this parameter exists (not `null`).
 *             - type: array
 *               description: Filter by values not matching those in this parameter.
 *               items:
 *                 type: string
 *                 title: $not
 *                 description: The values to not match.
 *         $gt:
 *           type: string
 *           title: $gt
 *           description: Filter by values greater than this parameter. Useful for numbers and dates only.
 *         $gte:
 *           type: string
 *           title: $gte
 *           description: Filter by values greater than or equal to this parameter. Useful for numbers and dates only.
 *         $lt:
 *           type: string
 *           title: $lt
 *           description: Filter by values less than this parameter. Useful for numbers and dates only.
 *         $lte:
 *           type: string
 *           title: $lte
 *           description: Filter by values less than or equal to this parameter. Useful for numbers and dates only.
 *         $like:
 *           type: string
 *           title: $like
 *           description: Apply a `like` filter. Useful for strings only.
 *         $re:
 *           type: string
 *           title: $re
 *           description: Apply a regex filter. Useful for strings only.
 *         $ilike:
 *           type: string
 *           title: $ilike
 *           description: Apply a case-insensitive `like` filter. Useful for strings only.
 *         $fulltext:
 *           type: string
 *           title: $fulltext
 *           description: Filter to apply on full-text properties.
 *         $overlap:
 *           type: array
 *           description: Filter arrays that have overlapping values with this parameter.
 *           items:
 *             type: string
 *             title: $overlap
 *             description: The values to match.
 *         $contains:
 *           type: array
 *           description: Filter arrays that contain some of the values of this parameter.
 *           items:
 *             type: string
 *             title: $contains
 *             description: The values to match.
 *         $contained:
 *           type: array
 *           description: Filter arrays that contain all values of this parameter.
 *           items:
 *             type: string
 *             title: $contained
 *             description: The values to match.
 *         $exists:
 *           type: boolean
 *           title: $exists
 *           description: Filter by whether a value for this parameter exists (not `null`).
 *       title: updated_at
 *   - name: region_id
 *     in: query
 *     description: The ID of the region the products are being viewed from. This is required if you're retrieving product variant prices with taxes.
 *     required: false
 *     schema:
 *       type: string
 *       title: region_id
 *       description: The ID of the region the products are being viewed from. This is required if you're retrieving product variant prices with taxes.
 *       externalDocs:
 *         url: https://docs.medusajs.com/resources/storefront-development/products/price/examples/tax-price
 *         description: "Storefront guide: How to show product variants' prices with taxes."
 *   - name: province
 *     in: query
 *     description: The lower-case ISO 3166-2 province code the products are being viewed from. This is useful to narrow down the tax context when calculating product variant prices with taxes.
 *     required: false
 *     schema:
 *       type: string
 *       title: province
 *       description: The lower-case ISO 3166-2 province code the products are being viewed from. This is useful to narrow down the tax context when calculating product variant prices with taxes.
 *       example: us-ca
 *       externalDocs:
 *         url: https://en.wikipedia.org/wiki/ISO_3166-2
 *         description: Learn more about ISO 3166-2
 *   - name: sales_channel_id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: sales_channel_id
 *           description: The ID of a sales channel to retrieve products in it.
 *         - type: array
 *           description: The IDs of sales channels to retrieve products in them.
 *           items:
 *             type: string
 *             title: sales_channel_id
 *             description: A sales channel's ID.
 *   - name: category_id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: category_id
 *           description: The ID of a product category to retrieve products in it.
 *         - type: array
 *           description: The ID of product categories to retrieve products in them.
 *           items:
 *             type: string
 *             title: category_id
 *             description: A product category's ID.
 *   - name: variants
 *     in: query
 *     description: Filter the products' variants.
 *     required: false
 *     schema:
 *       allOf:
 *         - type: object
 *           description: The product's variants.
 *           x-schemaName: StoreProductVariantParams
 *           properties:
 *             sku:
 *               oneOf:
 *                 - type: string
 *                   title: sku
 *                   description: The variant's SKU.
 *                 - type: array
 *                   description: The variant's SKUs.
 *                   items:
 *                     type: string
 *                     title: sku
 *                     description: A variant SKU.
 *             manage_inventory:
 *               type: boolean
 *               title: manage_inventory
 *               description: Filter by whether Medusa manages the variant's inventory.
 *             allow_backorder:
 *               type: boolean
 *               title: allow_backorder
 *               description: Filter by whether backorders are allowed for the variant.
 *             product_id:
 *               oneOf:
 *                 - type: string
 *                   title: product_id
 *                   description: Filter by the variant's product ID.
 *                 - type: array
 *                   description: Filter by the variant's product IDs.
 *                   items:
 *                     type: string
 *                     title: product_id
 *                     description: A variant's product ID.
 *             q:
 *               type: string
 *               title: q
 *               description: Search term to filter the variant's searchable properties.
 *             id:
 *               oneOf:
 *                 - type: string
 *                   title: id
 *                   description: Filter by the variant's ID.
 *                 - type: array
 *                   description: Filter by the variant's IDs.
 *                   items:
 *                     type: string
 *                     title: id
 *                     description: A variant's ID.
 *             options:
 *               type: object
 *               description: Filter by the variant's options.
 *               properties:
 *                 value:
 *                   type: string
 *                   title: value
 *                   description: Filter by the option's value.
 *                 option_id:
 *                   type: string
 *                   title: option_id
 *                   description: Filter by the option's option ID.
 *             created_at:
 *               type: object
 *               properties:
 *                 $and:
 *                   type: array
 *                   description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                 $or:
 *                   type: array
 *                   description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                 $eq:
 *                   oneOf:
 *                     - type: string
 *                       title: $eq
 *                       description: Filter by exact value.
 *                     - type: array
 *                       title: $eq
 *                       description: Filter by exact value.
 *                       items:
 *                         type: string
 *                 $ne:
 *                   type: string
 *                   title: $ne
 *                   description: Filter by not equal to the given value.
 *                 $in:
 *                   type: array
 *                   title: $in
 *                   description: Filter by values included in the given array.
 *                   items:
 *                     type: string
 *                 $nin:
 *                   type: array
 *                   title: $nin
 *                   description: Filter by values not included in the given array.
 *                   items:
 *                     type: string
 *                 $not:
 *                   oneOf:
 *                     - type: string
 *                       title: $not
 *                       description: Filter by not equal to the given value.
 *                     - type: object
 *                       title: $not
 *                       description: Filter by values not matching the conditions in this parameter.
 *                     - type: array
 *                       title: $not
 *                       description: Filter by values not matching the conditions in this parameter.
 *                       items:
 *                         type: string
 *                 $gt:
 *                   type: string
 *                   title: $gt
 *                   description: Filter by values greater than the given value.
 *                 $gte:
 *                   type: string
 *                   title: $gte
 *                   description: Filter by values greater than or equal to the given value.
 *                 $lt:
 *                   type: string
 *                   title: $lt
 *                   description: Filter by values less than the given value.
 *                 $lte:
 *                   type: string
 *                   title: $lte
 *                   description: Filter by values less than or equal to the given value.
 *                 $like:
 *                   type: string
 *                   title: $like
 *                   description: Apply a `like` filter. Useful for strings only.
 *                 $re:
 *                   type: string
 *                   title: $re
 *                   description: Apply a regex filter. Useful for strings only.
 *                 $ilike:
 *                   type: string
 *                   title: $ilike
 *                   description: Apply a case-insensitive `like` filter. Useful for strings only.
 *                 $fulltext:
 *                   type: string
 *                   title: $fulltext
 *                   description: Filter to apply on full-text properties.
 *                 $overlap:
 *                   type: array
 *                   title: $overlap
 *                   description: Filter to apply on array properties to find overlapping values.
 *                   items:
 *                     type: string
 *                 $contains:
 *                   type: array
 *                   title: $contains
 *                   description: Filter to apply on array properties to find contained values.
 *                   items:
 *                     type: string
 *                 $contained:
 *                   type: array
 *                   title: $contained
 *                   description: Filter to apply on array properties to find contained values.
 *                   items:
 *                     type: string
 *                 $exists:
 *                   type: boolean
 *                   title: $exists
 *                   description: Filter by whether a value exists or not.
 *               title: created_at
 *               description: The variant's created at.
 *             updated_at:
 *               type: object
 *               properties:
 *                 $and:
 *                   type: array
 *                   description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                 $or:
 *                   type: array
 *                   description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                 $eq:
 *                   oneOf:
 *                     - type: string
 *                       title: $eq
 *                       description: Filter by exact value.
 *                     - type: array
 *                       title: $eq
 *                       description: Filter by exact value.
 *                       items:
 *                         type: string
 *                 $ne:
 *                   type: string
 *                   title: $ne
 *                   description: Filter by not equal to the given value.
 *                 $in:
 *                   type: array
 *                   title: $in
 *                   description: Filter by values included in the given array.
 *                   items:
 *                     type: string
 *                 $nin:
 *                   type: array
 *                   title: $nin
 *                   description: Filter by values not included in the given array.
 *                   items:
 *                     type: string
 *                 $not:
 *                   oneOf:
 *                     - type: string
 *                       title: $not
 *                       description: Filter by not equal to the given value.
 *                     - type: object
 *                       title: $not
 *                       description: Filter by values not matching the conditions in this parameter.
 *                     - type: array
 *                       title: $not
 *                       description: Filter by values not matching the conditions in this parameter.
 *                       items:
 *                         type: string
 *                 $gt:
 *                   type: string
 *                   title: $gt
 *                   description: Filter by values greater than the given value.
 *                 $gte:
 *                   type: string
 *                   title: $gte
 *                   description: Filter by values greater than or equal to the given value.
 *                 $lt:
 *                   type: string
 *                   title: $lt
 *                   description: Filter by values less than the given value.
 *                 $lte:
 *                   type: string
 *                   title: $lte
 *                   description: Filter by values less than or equal to the given value.
 *                 $like:
 *                   type: string
 *                   title: $like
 *                   description: Apply a `like` filter. Useful for strings only.
 *                 $re:
 *                   type: string
 *                   title: $re
 *                   description: Apply a regex filter. Useful for strings only.
 *                 $ilike:
 *                   type: string
 *                   title: $ilike
 *                   description: Apply a case-insensitive `like` filter. Useful for strings only.
 *                 $fulltext:
 *                   type: string
 *                   title: $fulltext
 *                   description: Filter to apply on full-text properties.
 *                 $overlap:
 *                   type: array
 *                   title: $overlap
 *                   description: Filter to apply on array properties to find overlapping values.
 *                   items:
 *                     type: string
 *                 $contains:
 *                   type: array
 *                   title: $contains
 *                   description: Filter to apply on array properties to find contained values.
 *                   items:
 *                     type: string
 *                 $contained:
 *                   type: array
 *                   title: $contained
 *                   description: Filter to apply on array properties to find contained values.
 *                   items:
 *                     type: string
 *                 $exists:
 *                   type: boolean
 *                   title: $exists
 *                   description: Filter by whether a value exists or not.
 *               title: updated_at
 *               description: The variant's updated at.
 *             deleted_at:
 *               type: object
 *               properties:
 *                 $and:
 *                   type: array
 *                   description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                 $or:
 *                   type: array
 *                   description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *                   items:
 *                     type: object
 *                 $eq:
 *                   oneOf:
 *                     - type: string
 *                       title: $eq
 *                       description: Filter by exact value.
 *                     - type: array
 *                       title: $eq
 *                       description: Filter by exact value.
 *                       items:
 *                         type: string
 *                 $ne:
 *                   type: string
 *                   title: $ne
 *                   description: Filter by not equal to the given value.
 *                 $in:
 *                   type: array
 *                   title: $in
 *                   description: Filter by values included in the given array.
 *                   items:
 *                     type: string
 *                 $nin:
 *                   type: array
 *                   title: $nin
 *                   description: Filter by values not included in the given array.
 *                   items:
 *                     type: string
 *                 $not:
 *                   oneOf:
 *                     - type: string
 *                       title: $not
 *                       description: Filter by not equal to the given value.
 *                     - type: object
 *                       title: $not
 *                       description: Filter by values not matching the conditions in this parameter.
 *                     - type: array
 *                       title: $not
 *                       description: Filter by values not matching the conditions in this parameter.
 *                       items:
 *                         type: string
 *                 $gt:
 *                   type: string
 *                   title: $gt
 *                   description: Filter by values greater than the given value.
 *                 $gte:
 *                   type: string
 *                   title: $gte
 *                   description: Filter by values greater than or equal to the given value.
 *                 $lt:
 *                   type: string
 *                   title: $lt
 *                   description: Filter by values less than the given value.
 *                 $lte:
 *                   type: string
 *                   title: $lte
 *                   description: Filter by values less than or equal to the given value.
 *                 $like:
 *                   type: string
 *                   title: $like
 *                   description: Apply a `like` filter. Useful for strings only.
 *                 $re:
 *                   type: string
 *                   title: $re
 *                   description: Apply a regex filter. Useful for strings only.
 *                 $ilike:
 *                   type: string
 *                   title: $ilike
 *                   description: Apply a case-insensitive `like` filter. Useful for strings only.
 *                 $fulltext:
 *                   type: string
 *                   title: $fulltext
 *                   description: Filter to apply on full-text properties.
 *                 $overlap:
 *                   type: array
 *                   title: $overlap
 *                   description: Filter to apply on array properties to find overlapping values.
 *                   items:
 *                     type: string
 *                 $contains:
 *                   type: array
 *                   title: $contains
 *                   description: Filter to apply on array properties to find contained values.
 *                   items:
 *                     type: string
 *                 $contained:
 *                   type: array
 *                   title: $contained
 *                   description: Filter to apply on array properties to find contained values.
 *                   items:
 *                     type: string
 *                 $exists:
 *                   type: boolean
 *                   title: $exists
 *                   description: Filter by whether a value exists or not.
 *               title: deleted_at
 *               description: The variant's deleted at.
 *             limit:
 *               type: number
 *               title: limit
 *               description: Limit the number of items returned in the list.
 *               externalDocs:
 *                 url: "#pagination"
 *             offset:
 *               type: number
 *               title: offset
 *               description: The number of items to skip when retrieving a list.
 *               externalDocs:
 *                 url: "#pagination"
 *             order:
 *               type: string
 *               title: order
 *               description: The field to sort the data by. By default, the sort order is ascending. To change the order to descending, prefix the field name with `-`.
 *               externalDocs:
 *                 url: "#pagination"
 *             with_deleted:
 *               type: boolean
 *               title: with_deleted
 *               description: The variant's with deleted.
 *             fields:
 *               type: string
 *               title: fields
 *               description: Comma-separated fields that should be included in the returned data. If a field is prefixed with `+` it will be added to the default fields, using `-` will remove it from the default
 *                 fields. Without prefix it will replace the entire default fields.
 *               externalDocs:
 *                 url: "#select-fields-and-relations"
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *               title: $and
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *               title: $or
 *         - type: object
 *           description: Filter the products by their variants.
 *           properties:
 *             sku:
 *               oneOf:
 *                 - type: string
 *                   title: sku
 *                   description: Filter by the variant's sku.
 *                 - type: array
 *                   description: Filter by the variant's skus.
 *                   items:
 *                     type: string
 *                     title: sku
 *                     description: A variant's sku.
 *             ean:
 *               oneOf:
 *                 - type: string
 *                   title: ean
 *                   description: Filter by the variant's ean.
 *                 - type: array
 *                   description: Filter by the variant's eans.
 *                   items:
 *                     type: string
 *                     title: ean
 *                     description: A variant's ean.
 *             upc:
 *               oneOf:
 *                 - type: string
 *                   title: upc
 *                   description: Filter by the variant's upc.
 *                 - type: array
 *                   description: Filter by the variant's upcs.
 *                   items:
 *                     type: string
 *                     title: upc
 *                     description: A variant's upc.
 *             barcode:
 *               oneOf:
 *                 - type: string
 *                   title: barcode
 *                   description: Filter by the variant's barcode.
 *                 - type: array
 *                   description: Filter by the variant's barcodes.
 *                   items:
 *                     type: string
 *                     title: barcode
 *                     description: A variant's barcode.
 *   - name: country_code
 *     in: query
 *     description: The product's country code.
 *     required: false
 *     schema:
 *       type: string
 *       title: country_code
 *       description: The product's country code.
 *   - name: cart_id
 *     in: query
 *     description: The product's cart id.
 *     required: false
 *     schema:
 *       type: string
 *       title: cart_id
 *       description: The product's cart id.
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
 *   - name: external_id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: external_id
 *           description: Filter by a product's external ID.
 *         - type: array
 *           description: Filter by external IDs.
 *           items:
 *             type: string
 *             title: external_id
 *             description: The external ID.
 *   - name: option_value_id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: option_value_id
 *           description: Filter by a product option value ID to retrieve products that have variants with that option value.
 *         - type: array
 *           description: Filter by product option value IDs to retrieve products that have variants with those option values.
 *           items:
 *             type: string
 *             title: option_value_id
 *             description: The product option value ID.
 *   - name: option_id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: option_id
 *           description: Filter by a product option ID to retrieve products that have variants with that option.
 *         - type: array
 *           description: Filter by product option IDs to retrieve products that have variants with those options.
 *           items:
 *             type: string
 *             title: option_id
 *             description: The product option ID.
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
 *       sdk.store.product.list()
 *       .then(({ products, count, offset, limit }) => {
 *         console.log(products)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl '{backend_url}/store/products' \
 *       -H 'x-publishable-api-key: {your_publishable_api_key}'
 * tags:
 *   - Products
 * responses:
 *   "200":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/StoreProductListResponse"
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

