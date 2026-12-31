import { MetadataType } from "../common"
import { BaseFilterable } from "../dal"
import { OperatorMap } from "../dal/utils"

/**
 * @enum
 */
export type ProductStatus = "draft" | "proposed" | "published" | "rejected"

/**
 * @interface
 *
 * A product's data.
 */
export interface ProductDTO {
  /**
   * The ID of the product.
   */
  id: string
  /**
   * The title of the product.
   */
  title: string
  /**
   * The handle of the product. The handle can be used to create slug URL paths.
   */
  handle: string
  /**
   * The subttle of the product.
   */
  subtitle: string | null
  /**
   * The description of the product.
   */
  description: string | null
  /**
   * Whether the product is a gift card.
   */
  is_giftcard: boolean
  /**
   * The status of the product.
   */
  status: ProductStatus
  /**
   * The URL of the product's thumbnail.
   */
  thumbnail: string | null
  /**
   * The width of the product.
   */
  width: number | null
  /**
   * The weight of the product.
   */
  weight: number | null
  /**
   * The length of the product.
   */
  length: number | null
  /**
   * The height of the product.
   */
  height: number | null
  /**
   * The origin country of the product.
   */
  origin_country: string | null
  /**
   * The HS Code of the product.
   */
  hs_code: string | null
  /**
   * The MID Code of the product.
   */
  mid_code: string | null
  /**
   * The material of the product.
   */
  material: string | null
  /**
   * The associated product collection.
   *
   * @expandable
   */
  collection: ProductCollectionDTO | null
  /**
   * The associated product collection id.
   */
  collection_id: string | null
  /**
   * The associated product categories.
   *
   * @expandable
   */
  categories?: ProductCategoryDTO[] | null
  /**
   * The associated product type.
   *
   * @expandable
   */
  type: ProductTypeDTO | null
  /**
   * The associated product type id.
   */
  type_id: string | null
  /**
   * The associated product tags.
   *
   * @expandable
   */
  tags: ProductTagDTO[]
  /**
   * The associated product variants.
   *
   * @expandable
   */
  variants: ProductVariantDTO[]
  /**
   * The associated product options.
   *
   * @expandable
   */
  options: ProductOptionDTO[]
  /**
   * The associated product images.
   *
   * @expandable
   */
  images: ProductImageDTO[]
  /**
   * Whether the product can be discounted.
   */
  discountable?: boolean
  /**
   * The ID of the product in an external system. This is useful if you're integrating the product with a third-party service and want to maintain
   * a reference to the ID in the integrated service.
   */
  external_id: string | null
  /**
   * When the product was created.
   */
  created_at: string | Date
  /**
   * When the product was updated.
   */
  updated_at: string | Date
  /**
   * When the product was deleted.
   */
  deleted_at: string | Date
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product variant's data.
 */
export interface ProductVariantDTO {
  /**
   * The ID of the product variant.
   */
  id: string
  /**
   * The tile of the product variant.
   */
  title: string
  /**
   * The SKU of the product variant.
   */
  sku: string | null
  /**
   * The barcode of the product variant.
   */
  barcode: string | null
  /**
   * The EAN of the product variant.
   */
  ean: string | null
  /**
   * The UPC of the product variant.
   */
  upc: string | null
  /**
   * Whether the product variant can be ordered when it's out of stock.
   */
  allow_backorder: boolean
  /**
   * Whether the product variant's inventory should be managed by the core system.
   */
  manage_inventory: boolean
  /**
   * The thumbnail of the product variant form the product images.
   */
  thumbnail: string | null
  /**
   * Whether the product variant's requires shipping.
   */
  requires_shipping: boolean
  /**
   * The HS Code of the product variant.
   */
  hs_code: string | null
  /**
   * The origin country of the product variant.
   */
  origin_country: string | null
  /**
   * The MID Code of the product variant.
   */
  mid_code: string | null
  /**
   * The material of the product variant.
   */
  material: string | null
  /**
   * The weight of the product variant.
   */
  weight: number | null
  /**
   * The length of the product variant.
   */
  length: number | null
  /**
   * The height of the product variant.
   */
  height: number | null
  /**
   * The width of the product variant.
   */
  width: number | null
  /**
   * The associated product options.
   *
   * @expandable
   */
  options: ProductOptionValueDTO[]
  /**
   * The associated product images.
   *
   * @expandable
   */
  images: ProductImageDTO[]
  /**
   * Holds custom data in key-value pairs.
   */
  metadata: Record<string, unknown> | null
  /**
   * The associated product.
   *
   * @expandable
   */
  product?: ProductDTO | null
  /**
   * The associated product id.
   */
  product_id: string | null
  /**
   * he ranking of the variant among other variants associated with the product.
   */
  variant_rank?: number | null
  /**
   * When the product variant was created.
   */
  created_at: string | Date
  /**
   * When the product variant was updated.
   */
  updated_at: string | Date
  /**
   * When the product variant was deleted.
   */
  deleted_at: string | Date
}

/**
 * @interface
 *
 * A product category's data.
 */
export interface ProductCategoryDTO {
  /**
   * The ID of the product category.
   */
  id: string
  /**
   * The name of the product category.
   */
  name: string
  /**
   * The description of the product category.
   */
  description: string
  /**
   * The handle of the product category. The handle can be used to create slug URL paths.
   */
  handle: string
  /**
   * Whether the product category is active.
   */
  is_active: boolean
  /**
   * Whether the product category is internal. This can be used to only show the product category to admins and hide it from customers.
   */
  is_internal: boolean
  /**
   * The ranking of the product category among sibling categories.
   */
  rank: number
  /**
   * An external identifier for the product category, such as an ID from a third-party system.
   */
  external_id: string | null
  /**
   * The ranking of the product category among sibling categories.
   */
  metadata?: MetadataType
  /**
   * The associated parent category.
   *
   * @expandable
   */
  parent_category: ProductCategoryDTO | null
  /**
   * The associated parent category id.
   */
  parent_category_id: string | null
  /**
   * The associated child categories.
   *
   * @expandable
   */
  category_children: ProductCategoryDTO[]
  /**
   * The associated products.
   *
   * @expandable
   */
  products: ProductDTO[]
  /**
   * When the product category was created.
   */
  created_at: string | Date
  /**
   * When the product category was updated.
   */
  updated_at: string | Date
  /**
   * When the product category was deleted.
   */
  deleted_at?: string | Date
}

/**
 * @interface
 *
 * A product category to create.
 */
export interface CreateProductCategoryDTO {
  /**
   * The product category's name.
   */
  name: string
  /**
   * The product category's description.
   */
  description?: string
  /**
   * The product category's handle.
   */
  handle?: string
  /**
   * Whether the product category is active.
   */
  is_active?: boolean
  /**
   * Whether the product category is internal. This can be used to only show the product category to admins and hide it from customers.
   */
  is_internal?: boolean
  /**
   * The ranking of the category among sibling categories.
   */
  rank?: number
  /**
   * The ID of the parent product category, if it has any.
   */
  parent_category_id?: string | null
  /**
   * An external identifier for the product category, such as an ID from a third-party system.
   */
  external_id?: string | null
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

export interface UpsertProductCategoryDTO extends UpdateProductCategoryDTO {
  /**
   * The ID of the product category to update. If not provided, the product category is created. In this case, the `name` property is required.
   */
  id?: string
}

/**
 * @interface
 *
 * The data to update in a product category.
 */
export interface UpdateProductCategoryDTO {
  /**
   * The name of the product category.
   */
  name?: string
  /**
   * The product category's description.
   */
  description?: string
  /**
   * The handle of the product category.
   */
  handle?: string
  /**
   * Whether the product category is active.
   */
  is_active?: boolean
  /**
   * Whether the product category is internal. This can be used to only show the product category to admins and hide it from customers.
   */
  is_internal?: boolean
  /**
   * The ranking of the category among sibling categories.
   */
  rank?: number
  /**
   * The ID of the parent product category, if it has any.
   */
  parent_category_id?: string | null
  /**
   * An external identifier for the product category, such as an ID from a third-party system.
   */
  external_id?: string | null
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product tag's data.
 */
export interface ProductTagDTO {
  /**
   * The ID of the product tag.
   */
  id: string
  /**
   * The value of the product tag.
   */
  value: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
  /**
   * The associated products.
   *
   * @expandable
   */
  products?: ProductDTO[]
}

/**
 * @interface
 *
 * A product collection's data.
 */
export interface ProductCollectionDTO {
  /**
   * The ID of the product collection.
   */
  id: string
  /**
   * The title of the product collection.
   */
  title: string
  /**
   * The handle of the product collection. The handle can be used to create slug URL paths.
   */
  handle: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
  /**
   * When the product collection was created.
   */
  created_at: string | Date
  /**
   * When the product collection was updated.
   */
  updated_at: string | Date
  /**
   * When the product collection was deleted.
   */
  deleted_at?: string | Date
  /**
   * The associated products.
   *
   * @expandable
   */
  products?: ProductDTO[]
}

/**
 * @interface
 *
 * A product type's data.
 */
export interface ProductTypeDTO {
  /**
   * The ID of the product type.
   */
  id: string
  /**
   * The value of the product type.
   */
  value: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
  /**
   * When the product type was created.
   */
  created_at: string | Date
  /**
   * When the product type was updated.
   */
  updated_at: string | Date
  /**
   * When the product type was deleted.
   */
  deleted_at?: string | Date
}

/**
 * @interface
 *
 * A product option's data.
 *
 */
export interface ProductOptionDTO {
  /**
   * The ID of the product option.
   */
  id: string
  /**
   * The title of the product option.
   */
  title: string
  /**
   * Whether the product option is exclusive to a product or shared across products.
   *
   * @since 2.16.0
   */
  is_exclusive: boolean
  /**
   * The associated products.
   *
   * @expandable
   */
  products?: ProductDTO[] | null
  /**
   * The associated product option values.
   *
   * @expandable
   */
  values: ProductOptionValueDTO[]
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
  /**
   * When the product option was created.
   */
  created_at: string | Date
  /**
   * When the product option was updated.
   */
  updated_at: string | Date
  /**
   * When the product option was deleted.
   */
  deleted_at?: string | Date
}

/**
 * @interface
 *
 * The product <> product option link's data.
 */
export interface ProductProductOptionDTO {
  /**
   * The ID of the product product option link.
   */
  id: string
  /**
   * The associated product.
   */
  product_id: string
  /**
   * The associated product option.
   */
  product_option_id: string
}

/**
 * @interface
 *
 * The product image's data.
 *
 * @prop id - The ID of the product image.
 * @prop url - The URL of the product image.
 * @prop metadata - Holds custom data in key-value pairs.
 * @prop deleted_at - When the product image was deleted.
 */
export interface ProductImageDTO {
  /**
   * The ID of the product image.
   */
  id: string
  /**
   * The URL of the product image.
   */
  url: string
  /**
   * The rank of the product image.
   */
  rank: number
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
  /**
   * When the product image was created.
   */
  created_at: string | Date
  /**
   * When the product image was updated.
   */
  updated_at: string | Date
  /**
   * When the product image was deleted.
   */
  deleted_at?: string | Date
}

/**
 * @interface
 *
 * The product option value's data.
 *
 * @prop id - The ID of the product option value.
 * @prop value - The value of the product option value.
 * @prop option - The associated product option. It may only be available if the `option` relation is expanded.
 * @prop variant - The associated product variant. It may only be available if the `variant` relation is expanded.
 * @prop metadata - Holds custom data in key-value pairs.
 * @prop deleted_at - When the product option value was deleted.
 */
export interface ProductOptionValueDTO {
  /**
   * The ID of the product option value.
   */
  id: string
  /**
   * The value of the product option value.
   */
  value: string
  /**
   * The associated product option.
   *
   * @expandable
   */
  option?: ProductOptionDTO | null
  /**
   * The associated product option id.
   */
  option_id?: string | null
  /**
   * The rank of the value among its option's values.
   */
  rank?: number | null
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
  /**
   * When the product option value was created.
   */
  created_at: string | Date
  /**
   * When the product option value was updated.
   */
  updated_at: string | Date
  /**
   * When the product option value was deleted.
   */
  deleted_at?: string | Date
}

/**
 * @interface
 *
 * The filters to apply on retrieved products.
 *
 * @prop q - Search through the products' attributes, such as titles and descriptions, using this search term.
 * @prop handle - The handles to filter products by.
 * @prop id - The IDs to filter products by.
 * @prop tags - Filters on a product's tags.
 * @prop category_id - Filters on a product's category_id.
 * @prop collection_id - Filters a product by its associated collections.
 */

export interface FilterableProductProps
  extends BaseFilterable<FilterableProductProps> {
  /**
   * Search through the products' attributes, such as titles and descriptions, using this search term.
   */
  q?: string
  /**
   * The status to filter products by
   */
  status?:
    | ProductStatus
    | ProductStatus[]
    | OperatorMap<ProductStatus | ProductStatus[]>
  /**
   * The titles to filter products by.
   */
  title?: string | string[] | OperatorMap<string | string[]>
  /**
   * The handles to filter products by.
   */
  handle?: string | string[] | OperatorMap<string | string[]>
  /**
   * The skus to filter products by.
   */
  sku?: string | string[] | OperatorMap<string | string[]>
  /**
   * The IDs to filter products by.
   */
  id?: string | string[] | OperatorMap<string | string[]>
  /**
   * The external IDs to filter products by.
   */
  external_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filters only or excluding gift card products
   */
  is_giftcard?: boolean
  /**
   * Filters on a product's tags.
   */
  tags?: {
    /**
     * Filter a product by the IDs of their associated tags.
     */
    id?: string[]
  }

  /**
   * Filters on a product's options.
   *
   * @since 2.16.0
   */
  options?: {
    /**
     * Filter a product by the IDs of their associated options.
     */
    id?: string[]
  }
  /**
   * Filters on a product's variant properties.
   */
  variants?: {

    sku?: string | string[] | OperatorMap<string | string[]>
    ean?: string | string[] | OperatorMap<string | string[]>
    upc?: string | string[] | OperatorMap<string | string[]>
    barcode?: string | string[] | OperatorMap<string | string[]>

    options?: {
      value?: string
      option_id?: string
      option?: Record<string, any>
    }
  }

  /**
   * Filter a product by the ID of the associated type
   */
  type_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter a product by the ID of the associated option
   *
   * @since 2.16.0
   */
  option_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter a product by the IDs of the associated option values.
   *
   * @since 2.16.0
   */
  option_value_id?: string | string[]
  /**
   * Filter a product by the IDs of their associated categories.
   */
  categories?: { id: string | string[] | OperatorMap<string | string[]> }
  /**
   * Filters a product by the IDs of their associated collections.
   */
  collection_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filters a product based on when it was created
   */
  created_at?: string | OperatorMap<string>
  /**
   * Filters a product based on when it was updated
   */
  updated_at?: string | OperatorMap<string>
  /**
   * Filters soft-deleted products based on the date they were deleted at.
   */
  deleted_at?: string | OperatorMap<string>
}

/**
 * @interface
 *
 * The filters to apply on retrieved product tags.
 *
 * @prop id - The IDs to filter product tags by.
 * @prop value - The value to filter product tags by.
 */
export interface FilterableProductTagProps
  extends BaseFilterable<FilterableProductTagProps> {
  /**
   * Search through the tags' values.
   */
  q?: string
  /**
   * The IDs to filter product tags by.
   */
  id?: string | string[]
  /**
   * The value to filter product tags by.
   */
  value?: string | string[]
}

/**
 * @interface
 *
 * The filters to apply on retrieved product types.
 *
 * @prop id - The IDs to filter product types by.
 * @prop value - The value to filter product types by.
 */
export interface FilterableProductTypeProps
  extends BaseFilterable<FilterableProductTypeProps> {
  /**
   * Search through the types' values.
   */
  q?: string
  /**
   * The IDs to filter product types by.
   */
  id?: string | string[]
  /**
   * The value to filter product types by.
   */
  value?: string
}

/**
 * @interface
 *
 * The filters to apply on retrieved product options.
 *
 * @prop id - The IDs to filter product options by.
 * @prop title - The titles to filter product options by.
 * @prop product_id - Filter the product options by their associated products' IDs.
 */
export interface FilterableProductOptionProps
  extends BaseFilterable<FilterableProductOptionProps> {
  /**
   * Search through the options' titles.
   */
  q?: string
  /**
   * The IDs to filter product options by.
   */
  id?: string | string[]
  /**
   * The titles to filter product options by.
   */
  title?: string | string[]
  /**
   * Filter the product options by whether they are exclusive to a product or shared across products.
   *
   * @since 2.16.0
   */
  is_exclusive?: boolean
}

/**
 * @interface
 *
 * The filters to apply on retrieved product option values.
 *
 * @prop id - The IDs to filter product options by.
 * @prop value - The values to filter product options by.
 */
export interface FilterableProductOptionValueProps
  extends BaseFilterable<FilterableProductOptionValueProps> {
  /**
   * Search through the option values' values.
   */
  q?: string
  /**
   * The IDs to filter product options values by.
   */
  id?: string | string[]
  /**
   * The values to filter product option values by.
   */
  value?: string | string[]
  /**
   * The Product Option IDs to filter product option values by.
   */
  option_id?: string | string[]
}

/**
 * @interface
 *
 * The filters to apply on retrieved product collections.
 *
 * @prop id - The IDs to filter product collections by.
 * @prop title - The title to filter product collections by.
 */
export interface FilterableProductCollectionProps
  extends BaseFilterable<FilterableProductCollectionProps> {
  /**
   * Search through the collections' titles.
   */
  q?: string
  /**
   * The IDs to filter product collections by.
   */
  id?: string | string[]
  /**
   * The handles to filter product collections by.
   */
  handle?: string | string[]
  /**
   * The title to filter product collections by.
   */
  title?: string | string[]
}

/**
 * @interface
 *
 * The filters to apply on retrieved product variants.
 *
 * @prop id - The IDs to filter product variants by.
 * @prop sku - The SKUs to filter product variants by.
 * @prop product_id - Filter the product variants by their associated products' IDs.
 * @prop options - Filter product variants by their associated options.
 */
export interface FilterableProductVariantProps
  extends BaseFilterable<FilterableProductVariantProps> {
  /**
   * Search through the title and different code attributes on the variant
   */
  q?: string

  /**
   * The IDs to filter product variants by.
   */
  id?: string | string[] | OperatorMap<string | string[]>

  /**
   * The SKUs to filter product variants by.
   */
  sku?: string | string[] | OperatorMap<string | string[]>

  /**
   * The EANs to filter product variants by.
   */
  ean?: string | string[] | OperatorMap<string | string[]>

  /**
   * The UPCs to filter product variants by.
   */
  upc?: string | string[] | OperatorMap<string | string[]>

  /**
   * The barcodes to filter product variants by.
   */
  barcode?: string | string[] | OperatorMap<string | string[]>    
   

  /**
   * Filter the product variants by their associated products' IDs.
   */
  product_id?: string | string[] | OperatorMap<string | string[]>

  /**
   * Filter the product variants by their thumbnails' URLs.
   *
   * @since 2.25.8
   */
  thumbnail?: string | string[] | OperatorMap<string | string[]>

  /**
   * Filter product variants by their associated options.
   */
  options?: {
    value?: string
    option_id?: string
    option?: Record<string, any>
  }
}

/**
 * @interface
 *
 * The filters to apply on retrieved product categories.
 *
 * @prop id - The IDs to filter product categories by.
 * @prop name - The names to filter product categories by.
 * @prop parent_category_id - Filter product categories by their parent category's ID.
 * @prop handle - The handles to filter product categories by.
 * @prop is_active - Filter product categories by whether they're active.
 * @prop is_internal - Filter product categories by whether they're internal.
 * @prop include_descendants_tree - Whether to include children of retrieved product categories.
 */
export interface FilterableProductCategoryProps
  extends BaseFilterable<FilterableProductCategoryProps> {
  /**
   * Filter product categories based on searchable fields
   */
  q?: string
  /**
   * The IDs to filter product categories by.
   */
  id?: string | string[]
  /**
   * The names to filter product categories by.
   */
  name?: string | string[]
  /**
   * Filter product categories by their parent category's ID.
   */
  parent_category_id?: string | string[] | null
  /**
   * The handles to filter product categories by.
   */
  handle?: string | string[]
  /**
   * Filter product categories by whether they're active.
   */
  is_active?: boolean
  /**
   * Filter product categories by whether they're internal.
   */
  is_internal?: boolean
  /**
   * Filter product categories by external ID.
   */
  external_id?: string | string[] | null
  /**
   * Whether to include children of retrieved product categories.
   */
  include_descendants_tree?: boolean
  /**
   * Whether to include parents of retrieved product categories.
   */
  include_ancestors_tree?: boolean
}

/**
 * @interface
 *
 * A product collection to create.
 *
 * @prop title - The product collection's title.
 * @prop handle - The product collection's handle. If not provided, the value of this attribute is set to the slug version of the title.
 * @prop products - The products to associate with the collection.
 * @prop metadata - Holds custom data in key-value pairs.
 */
export interface CreateProductCollectionDTO {
  /**
   * The product collection's title.
   */
  title: string
  /**
   * The product collection's handle. If not provided, the value of this attribute is set to the slug version of the title.
   */
  handle?: string
  /**
   * The products to associate with the collection.
   */
  product_ids?: string[]
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * The product collection to create or update.
 */
export interface UpsertProductCollectionDTO extends UpdateProductCollectionDTO {
  /**
   * The ID of the product collection to update. If not provided,
   * the product collection is created. In this case, the `title` property is
   * required.
   */
  id?: string
}

/**
 * @interface
 *
 * The data to update in a product collection. The `id` is used to identify which product collection to update.
 */
export interface UpdateProductCollectionDTO {
  /**
   * The value of the product collection.
   */
  value?: string
  /**
   * The title of the product collection.
   */
  title?: string
  /**
   * The handle of the product collection.
   */
  handle?: string
  /**
   * The IDs of the products to associate with the product collection.
   */
  product_ids?: string[]
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product type to create.
 */
export interface CreateProductTypeDTO {
  /**
   * The product type's value.
   */
  value: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product type to create or update
 */
export interface UpsertProductTypeDTO extends UpdateProductTypeDTO {
  /**
   * The product type's ID. If provided, the product
   * tag is updated. Otheriwse, it's created.
   * In that case, the `value` property is required.
   */
  id?: string
}

/**
 * @interface
 *
 * The data to update in a product type. The `id` is used to identify which product type to update.
 */
export interface UpdateProductTypeDTO {
  /**
   * The new value of the product type.
   */
  value?: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product image to create.
 */
export interface CreateProductImageDTO {
  /**
   * The product image's URL.
   */
  url: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product image to create or update.
 */
export interface UpsertProductImageDTO extends UpdateProductImageDTO {
  /**
   * The product image's ID. If not provided, the `url` property is required. When updating a product,
   * its image with that URL is kept, with its ID, metadata and variants. If the product has no image
   * with that URL, the image is created.
   */
  id?: string
}

/**
 * @interface
 *
 * The data to update in a product image. The `id` is used to identify which product image to update.
 */
export interface UpdateProductImageDTO {
  /**
   * The new URL of the product image.
   */
  url?: string
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product tag to create.
 */
export interface CreateProductTagDTO {
  /**
   * The value of the product tag.
   */
  value: string
}

/**
 * @interface
 *
 * A product tag to create or update.
 */
export interface UpsertProductTagDTO extends UpdateProductTagDTO {
  /**
   * The ID of the product tag to update. If not provided, the tag
   * is created. In that case, the `value` property is required.
   */
  id?: string
}

/**
 *
 * @interface
 *
 * The data to update in a product tag. The `id` is used to identify which product tag to update.
 */
export interface UpdateProductTagDTO {
  /**
   * The value of the product tag.
   */
  value?: string
}

/**
 * @interface
 *
 * A product option to create.
 */
export interface CreateProductOptionDTO {
  /**
   * The product option's title.
   */
  title: string
  /**
   * The product option values.
   */
  values: string[]
  /**
   * The rank for each option value. The key is the option value, and the value is the rank.
   *
   * @since 2.16.0
   */
  ranks?: Record<string, number>
  /**
   * Whether the product option is exclusive to a product or shared across products.
   *
   * @since 2.16.0
   */
  is_exclusive?: boolean
  /**
   * The metadata of the product option.
   *
   * @since 2.16.0
   */
  metadata?: MetadataType
}

export interface CreateProductOptionValueDTO {
  /**
   * The value of the product option value.
   */
  value: string
  /**
   * The rank of the product option value among other option values.
   *
   * @since 2.16.0
   */
  rank?: number
  /**
   * The metadata of the product option value.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product option to create or update.
 */
export interface UpsertProductOptionDTO extends UpdateProductOptionDTO {
  /**
   * The ID of the product option to update. If not provided, the product
   * option is created. In that case, the `title` and `values` properties are
   * required.
   */
  id?: string
}

export interface UpdateProductOptionDTO {
  /**
   * The product option's title.
   */
  title?: string
  /**
   * The product option values.
   */
  values?: string[]
  /**
   * The rank for each option value. The key is the option value, and the value is the rank.
   *
   * @since 2.16.0
   *
   * @example
   * {
   *   "Small": 1,
   *   "Medium": 2,
   *   "Large": 3
   * }
   */
  ranks?: Record<string, number>
  /**
   * Whether the product option is exclusive to a product or shared across products.
   *
   * @since 2.16.0
   */
  is_exclusive?: boolean
  /**
   * The metadata of the product option.
   *
   * @since 2.16.0
   */
  metadata?: MetadataType
}

export interface UpdateProductOptionValueDTO {
  /**
   * The value of the product option value.
   */
  value?: string
  /**
   * The metadata of the product option value.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * Inventory kit for creating a product variant.
 */
export interface CreateProductVariantInventoryKit {
  inventory_item_id: string
  required_quantity?: number
}

/**
 * @interface
 *
 * A product variant to create.
 */
export interface CreateProductVariantDTO {
  /**
   * The id of the product
   */
  product_id?: string
  /**
   * The tile of the product variant.
   */
  title: string
  /**
   * The SKU of the product variant.
   */
  sku?: string | null
  /**
   * The barcode of the product variant.
   */
  barcode?: string | null
  /**
   * The EAN of the product variant.
   */
  ean?: string | null
  /**
   * The UPC of the product variant.
   */
  upc?: string | null
  /**
   * Whether the product variant can be ordered when it's out of stock.
   */
  allow_backorder?: boolean
  /**
   *  Whether the product variant's inventory should be managed by the core system.
   */
  manage_inventory?: boolean
  /**
   * The variant's inventory items. It's only
   * available if `manage_inventory` is enabled.
   */
  inventory_items?: CreateProductVariantInventoryKit[]
  /**
   * The HS Code of the product variant.
   */
  hs_code?: string | null
  /**
   * The origin country of the product variant.
   */
  origin_country?: string | null
  /**
   * The MID Code of the product variant.
   */
  mid_code?: string | null
  /**
   * The material of the product variant.
   */
  material?: string | null
  /**
   * The weight of the product variant.
   */
  weight?: number | null
  /**
   * The length of the product variant.
   */
  length?: number | null
  /**
   * The height of the product variant.
   */
  height?: number | null
  /**
   * The width of the product variant.
   */
  width?: number | null
  /**
   * The options of the variant. Each key is an option's title, and value
   * is an option's value. If an option with the specified title doesn't exist,
   * a new one is created.
   *
   * @example
   * `{ Color: "Blue" }`
   */
  options?: Record<string, string>
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product variant to create or update.
 *
 * @privateRemarks
 * Shouldn't this type support passing a `product_id`? In case a variant
 * is created.
 */
export interface UpsertProductVariantDTO extends UpdateProductVariantDTO {
  /**
   * The ID of the product variant to update.
   */
  id?: string
}

/**
 * @interface
 *
 * The data to update in a product variant. The `id` is used to identify which product variant to update.
 */
export interface UpdateProductVariantDTO {
  /**
   * The tile of the product variant.
   */
  title?: string
  /**
   * The SKU of the product variant.
   */
  sku?: string | null
  /**
   * The barcode of the product variant.
   */
  barcode?: string | null
  /**
   * The EAN of the product variant.
   */
  ean?: string | null
  /**
   * The UPC of the product variant.
   */
  upc?: string | null
  /**
   * The thumbnail of the product variant.
   */
  thumbnail?: string | null
  /**
   * Whether the product variant can be ordered when it's out of stock.
   */
  allow_backorder?: boolean
  /**
   * Whether the product variant's inventory should be managed by the core system.
   */
  manage_inventory?: boolean
  /**
   * The HS Code of the product variant.
   */
  hs_code?: string | null
  /**
   * The origin country of the product variant.
   */
  origin_country?: string | null
  /**
   * The MID Code of the product variant.
   */
  mid_code?: string | null
  /**
   * The material of the product variant.
   */
  material?: string | null
  /**
   * The weight of the product variant.
   */
  weight?: number | null
  /**
   * The length of the product variant.
   */
  length?: number | null
  /**
   * The height of the product variant.
   */
  height?: number | null
  /**
   * The width of the product variant.
   */
  width?: number | null
  /**
   * The product variant options to associate with the product variant.
   */
  options?: Record<string, string>
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * A product to create.
 */
export interface CreateProductDTO {
  /**
   * Optionally pass an ID when creating a product.
   */
  id?: string
  /**
   * The title of the product.
   */
  title: string
  /**
   * The subttle of the product.
   */
  subtitle?: string | null
  /**
   * The description of the product.
   */
  description?: string | null
  /**
   * Whether the product is a gift card.
   */
  is_giftcard?: boolean
  /**
   * Whether the product can be discounted.
   */
  discountable?: boolean
  /**
   * The URL of the product's thumbnail.
   */
  thumbnail?: string | null
  /**
   * The handle of the product. The handle can be used to create slug URL paths.
   * If not supplied, the value of the `handle` attribute of the product is set to the slug version of the `title` attribute.
   */
  handle?: string | null
  /**
   * The status of the product.
   */
  status?: ProductStatus
  /**
   * The associated images to created or updated.
   */
  images?: UpsertProductImageDTO[]
  /**
   * The id of the product in an external system
   */
  external_id?: string | null
  /**
   * The product type id to associate with the product.
   */
  type_id?: string | null
  /**
   * The product collection to associate with the product.
   */
  collection_id?: string | null
  /**
   * The tags to be associated with the product.
   */
  tag_ids?: string[]
  /**
   * The product categories to associate with the product.
   */
  category_ids?: string[]
  /**
   * The product options to be created and/or associated with the product.
   */
  options?: (
    | CreateProductOptionDTO
    | {
        /**
         * The ID of the product option to link.
         */
        id: string
        /**
         * The IDs of specific option values to link. If undefined, every value will be added to the product by default.
         */
        value_ids?: string[]
      }
  )[]
  /**
   * The product variants to be created and associated with the product.
   */
  variants?: CreateProductVariantDTO[]
  /**
   * The width of the product.
   */
  width?: number | null
  /**
   * The height of the product.
   */
  height?: number | null
  /**
   * The length of the product.
   */
  length?: number | null
  /**
   * The weight of the product.
   */
  weight?: number | null
  /**
   * The origin country of the product.
   */
  origin_country?: string | null
  /**
   * The HS Code of the product.
   */
  hs_code?: string | null
  /**
   * The material of the product.
   */
  material?: string | null
  /**
   * The MID Code of the product.
   */
  mid_code?: string | null
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * A product to be created or updated.
 */
export interface UpsertProductDTO extends UpdateProductDTO {
  /**
   * The ID of the product to update. If not provided, a product
   * is created instead. In that case, the `title` property is required.
   */
  id?: string
}

/**
 * @interface
 *
 * The data to update in a product.
 */
export interface UpdateProductDTO {
  /**
   * The title of the product.
   */
  title?: string
  /**
   * The subttle of the product.
   */
  subtitle?: string | null
  /**
   * The description of the product.
   */
  description?: string | null
  /**
   * Whether the product is a gift card.
   */
  is_giftcard?: boolean
  /**
   * Whether the product can be discounted.
   */
  discountable?: boolean
  /**
   * The URL of the product's thumbnail.
   */
  thumbnail?: string | null
  /**
   * The handle of the product. The handle can be used to create slug URL paths.
   * If not supplied, the value of the `handle` attribute of the product is set to the slug version of the `title` attribute.
   */
  handle?: string
  /**
   * The status of the product.
   */
  status?: ProductStatus
  /**
   * The associated images to create or update.
   */
  images?: UpsertProductImageDTO[]
  /**
   * The id of the product in an external system
   */
  external_id?: string | null
  /**
   * The product type to associate with the product.
   */
  type_id?: string | null
  /**
   * The product collection to associate with the product.
   */
  collection_id?: string | null
  /**
   * The tags to associate with the product
   */
  tag_ids?: string[]
  /**
   * The product categories to associate with the product.
   */
  category_ids?: string[]
  /**
   * The product options to associate with the product. Their order is the
   * order of the options on the product.
   */
  option_ids?: string[]
  /**
   * The product variants to be created and associated with the product.
   * You can also update existing product variants associated with the product.
   */
  variants?: UpsertProductVariantDTO[]
  /**
   * The width of the product.
   */
  width?: number | null
  /**
   * The height of the product.
   */
  height?: number | null
  /**
   * The length of the product.
   */
  length?: number | null
  /**
   * The weight of the product.
   */
  weight?: number | null
  /**
   * The origin country of the product.
   */
  origin_country?: string | null
  /**
   * The HS Code of the product.
   */
  hs_code?: string | null
  /**
   * The material of the product.
   */
  material?: string | null
  /**
   * The MID Code of the product.
   */
  mid_code?: string | null
  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * @interface
 *
 * The details of a product option and product pair.
 */
export type ProductOptionProductPair = {
  /**
   * The product option's ID.
   */
  product_option_id: string

  /**
   * The product's ID.
   */
  product_id: string

  /**
   * The IDs of specific option values to link. If not provided, all values will be linked.
   */
  product_option_value_ids?: string[]
}

/**
 * @interface
 *
 * The details to update option values linked to a product's option.
 */
export type ProductOptionProductValueUpdate = {
  /**
   * The product option's ID.
   */
  product_option_id: string

  /**
   * The product's ID.
   */
  product_id: string

  /**
   * The IDs of specific option values to add to the product option, or value
   * objects to create and link.
   */
  add?: (string | { value: string })[]

  /**
   * The IDs of specific option values to remove from the product option.
   */
  remove?: string[]

  /**
   * The rank of each of the option's values. The keys are the option values,
   * and the values are their respective ranks. Only exclusive options can have
   * their values ranked through a product. The values of global options are
   * ranked by updating the option itself.
   *
   * @since 2.24.2
   */
  ranks?: Record<string, number>
}

/**
 * The attributes to update in the product with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductWithIdDTO extends UpdateProductDTO {
  /**
   * The ID of the product to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the products matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductWithSelectorDTO {
  /**
   * The filters specifying which products to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductProps

  /**
   * The attributes to update in the products.
   *
   * @since 2.25.8
   */
  data: UpdateProductDTO
}

/**
 * The attributes to update in the product variant with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductVariantWithIdDTO extends UpdateProductVariantDTO {
  /**
   * The ID of the product variant to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product variants matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductVariantWithSelectorDTO {
  /**
   * The filters specifying which product variants to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductVariantProps

  /**
   * The attributes to update in the product variants.
   *
   * @since 2.25.8
   */
  data: UpdateProductVariantDTO
}

/**
 * The attributes to update in the product tag with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductTagWithIdDTO extends UpdateProductTagDTO {
  /**
   * The ID of the product tag to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product tags matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductTagWithSelectorDTO {
  /**
   * The filters specifying which product tags to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductTagProps

  /**
   * The attributes to update in the product tags.
   *
   * @since 2.25.8
   */
  data: UpdateProductTagDTO
}

/**
 * The attributes to update in the product type with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductTypeWithIdDTO extends UpdateProductTypeDTO {
  /**
   * The ID of the product type to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product types matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductTypeWithSelectorDTO {
  /**
   * The filters specifying which product types to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductTypeProps

  /**
   * The attributes to update in the product types.
   *
   * @since 2.25.8
   */
  data: UpdateProductTypeDTO
}

/**
 * The attributes to update in the product option with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductOptionWithIdDTO extends UpdateProductOptionDTO {
  /**
   * The ID of the product option to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product options matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductOptionWithSelectorDTO {
  /**
   * The filters specifying which product options to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductOptionProps

  /**
   * The attributes to update in the product options.
   *
   * @since 2.25.8
   */
  data: UpdateProductOptionDTO
}

/**
 * The attributes to update in the product option value with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductOptionValueWithIdDTO extends UpdateProductOptionValueDTO {
  /**
   * The ID of the product option value to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product option values matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductOptionValueWithSelectorDTO {
  /**
   * The filters specifying which product option values to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductOptionValueProps

  /**
   * The attributes to update in the product option values.
   *
   * @since 2.25.8
   */
  data: UpdateProductOptionValueDTO
}

/**
 * The attributes to update in the product collection with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductCollectionWithIdDTO extends UpdateProductCollectionDTO {
  /**
   * The ID of the product collection to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product collections matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductCollectionWithSelectorDTO {
  /**
   * The filters specifying which product collections to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductCollectionProps

  /**
   * The attributes to update in the product collections.
   *
   * @since 2.25.8
   */
  data: UpdateProductCollectionDTO
}

/**
 * The attributes to update in the product category with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateProductCategoryWithIdDTO extends UpdateProductCategoryDTO {
  /**
   * The ID of the product category to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the product categories matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateProductCategoryWithSelectorDTO {
  /**
   * The filters specifying which product categories to update.
   *
   * @since 2.25.8
   */
  selector: FilterableProductCategoryProps

  /**
   * The attributes to update in the product categories.
   *
   * @since 2.25.8
   */
  data: UpdateProductCategoryDTO
}
