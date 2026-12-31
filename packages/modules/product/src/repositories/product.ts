import { Product, ProductOption, ProductVariant } from "@models"

import { Context, DAL, InferEntityType } from "@medusajs/framework/types"
import {
  arrayDifference,
  DALUtils,
  deepCopy,
  generateEntityId,
  isPresent,
  MedusaError,
  mergeMetadata,
} from "@medusajs/framework/utils"
import {
  SqlEntityManager,
  wrap,
} from "@medusajs/framework/mikro-orm/postgresql"
import { ProductOptionOrder } from "../types"
import { resolveAllowedOptionValues } from "../utils/resolve-allowed-option-values"

export class ProductRepository extends DALUtils.mikroOrmBaseRepositoryFactory(
  Product
) {
  constructor(...args: any[]) {
    // @ts-ignore
    super(...arguments)
  }

  /**
   * Identify the relations to load for the given update.
   * @param update
   * @returns
   */
  static #getProductDeepUpdateRelationsToLoad(
    productsToUpdate: any[]
  ): string[] {
    const relationsToLoad = new Set<string>()
    productsToUpdate.forEach((productToUpdate) => {
      if (productToUpdate.options) {
        relationsToLoad.add("options")
        relationsToLoad.add("options.values")
      }
      if (productToUpdate.variants) {
        relationsToLoad.add("options")
        relationsToLoad.add("options.values")
        relationsToLoad.add("variants")
        relationsToLoad.add("variants.options")
        relationsToLoad.add("variants.options.option")
      }
      if (productToUpdate.tags) relationsToLoad.add("tags")
      if (productToUpdate.categories) relationsToLoad.add("categories")
      if (productToUpdate.images) relationsToLoad.add("images")
      if (productToUpdate.collection) relationsToLoad.add("collection")
      if (productToUpdate.type) relationsToLoad.add("type")
    })
    return Array.from(relationsToLoad)
  }

  /**
   * Clears the thumbnails of the products and their variants that are images the updates remove.
   * It must run before the updates are assigned, so that thumbnails set in the updates are kept.
   *
   * Products can have thousands of variants, so it only loads the ones to clear.
   */
  static async #clearRemovedImageThumbnails(
    productsToUpdate: {
      id: string
      images?: { id?: string; url?: string }[]
    }[],
    productsMap: Map<string, InferEntityType<typeof Product>>,
    manager: SqlEntityManager
  ) {
    const removedUrlsByProductId = new Map<string, string[]>()

    for (const { id: productId, images } of productsToUpdate) {
      if (!images) {
        continue
      }

      const product = productsMap.get(productId)!
      const urlsById = new Map(product.images.map(({ id, url }) => [id, url]))
      // Existing images can be kept by passing only their ID
      const keptUrls = new Set(
        images.map(({ id, url }) => url ?? urlsById.get(id!))
      )
      const removedUrls = [...urlsById.values()].filter(
        (url) => !keptUrls.has(url)
      )

      if (!removedUrls.length) {
        continue
      }

      removedUrlsByProductId.set(productId, removedUrls)

      if (removedUrls.includes(product.thumbnail!)) {
        product.thumbnail = null
      }
    }

    if (!removedUrlsByProductId.size) {
      return
    }

    const variants = await manager.find<InferEntityType<typeof ProductVariant>>(
      ProductVariant.name,
      {
        product_id: [...removedUrlsByProductId.keys()],
        thumbnail: [...new Set([...removedUrlsByProductId.values()].flat())],
      },
      { fields: ["id", "product_id", "thumbnail"] } as any
    )

    for (const variant of variants) {
      // The query matches the removed images of all products
      if (
        removedUrlsByProductId
          .get(variant.product_id!)!
          .includes(variant.thumbnail!)
      ) {
        variant.thumbnail = null
      }
    }
  }

  async deepUpdate(
    productsToUpdate: ({ id: string } & any)[],
    validateVariantOptions: (
      variants: any[],
      options: InferEntityType<typeof ProductOption>[],
      productId: string,
      allowedValueIds?: Set<string>
    ) => void,
    expectedOptionIdsMap: Map<string, Set<string>> = new Map(),
    valueIdsByProductId: Map<string, Set<string>> = new Map(),
    context: Context = {}
  ): Promise<InferEntityType<typeof Product>[]> {
    const productsToUpdate_ = deepCopy(productsToUpdate)
    const productIdsToUpdate: string[] = []

    productsToUpdate_.forEach((productToUpdate) => {
      productIdsToUpdate.push(productToUpdate.id)
    })

    const relationsToLoad =
      ProductRepository.#getProductDeepUpdateRelationsToLoad(productsToUpdate_)

    // Splitting the populate into per-relation calls avoids a pathological
    // slow path in MikroORM where a combined `find({populate})` over deep
    // relations becomes orders of magnitude slower at moderate batch sizes
    const products = await this.findByIdsWithSplitPopulate(
      productIdsToUpdate,
      relationsToLoad,
      context
    )
    const productsMap = new Map(products.map((p) => [p.id, p]))

    const productIds = Array.from(productsMap.keys())
    const productsNotFound = arrayDifference(productIdsToUpdate, productIds)

    if (productsNotFound.length > 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Unable to update the products with ids: ${productsNotFound.join(", ")}`
      )
    }

    await ProductRepository.#clearRemovedImageThumbnails(
      productsToUpdate_,
      productsMap,
      super.getActiveManager<SqlEntityManager>(context)
    )

    for (const productToUpdate of productsToUpdate_) {
      const product = productsMap.get(productToUpdate.id)!
      const wrappedProduct = wrap(product)

      if (productToUpdate.options) {
        wrappedProduct.assign({ options: productToUpdate.options })
        delete productToUpdate.options
      }

      if (productToUpdate.variants) {
        productToUpdate.variants = productToUpdate.variants.map(
          ({ options, ...variant }: any) =>
            isPresent(options) ? { ...variant, options } : variant
        )

        const expectedOptionIds = expectedOptionIdsMap.get(product.id)
        const optionsForValidation = expectedOptionIds
          ? product.options.filter((o) => expectedOptionIds.has(o.id))
          : product.options
        const allowedValueIds = valueIdsByProductId.get(product.id)

        validateVariantOptions(
          productToUpdate.variants,
          optionsForValidation,
          product.id,
          allowedValueIds
        )

        productToUpdate.variants.forEach((variant: any) => {
          if (variant.options) {
            variant.options = Object.entries(variant.options).map(
              ([key, value]) => {
                const productOption = product.options.find(
                  (option) => option.title === key
                )!
                const productOptionValue = resolveAllowedOptionValues({
                  optionTitle: key,
                  value,
                  optionValues: productOption.values,
                  allowedValueIds,
                })
                return productOptionValue.id
              }
            )
          }
        })
      }

      if (productToUpdate.tags) {
        productToUpdate.tags = productToUpdate.tags.map(
          (t: { id: string }) => t.id
        )
      }
      if (productToUpdate.categories) {
        productToUpdate.categories = productToUpdate.categories.map(
          (c: { id: string }) => c.id
        )
      }
      if (productToUpdate.images) {
        // An image passed without an ID is the product's image with that URL, unless that one is passed by
        // its ID. Otherwise, saving the same URLs would create the images again without their metadata
        // and variants.
        const passedIds = new Set(
          productToUpdate.images.map((image: any) => image.id)
        )
        const existingIdsByUrl = new Map<string, string[]>()
        for (const image of product.images) {
          if (!passedIds.has(image.id)) {
            existingIdsByUrl.set(image.url, [
              ...(existingIdsByUrl.get(image.url) ?? []),
              image.id,
            ])
          }
        }

        productToUpdate.images = productToUpdate.images.map(
          (image: any, index: number) => {
            const id = image.id ?? existingIdsByUrl.get(image.url)?.shift()

            return { ...image, ...(id ? { id } : {}), rank: index }
          }
        )
      }

      if (isPresent(productToUpdate.metadata)) {
        productToUpdate.metadata = mergeMetadata(
          product.metadata ?? {},
          productToUpdate.metadata
        )
      }

      wrappedProduct.assign(productToUpdate)
    }

    // Doing this to ensure updates are returned in the same order they were provided,
    // since some core flows rely on this.
    // This is a high level of coupling though.
    return productsToUpdate_.map(
      (productToUpdate) => productsMap.get(productToUpdate.id)!
    )
  }

  /**
   * Loads products by id with the given relations using sequential per-relation
   * populate() calls instead of one combined find({populate}) — see deepUpdate
   * for the rationale (combined populate is dramatically slower for moderate
   * batch sizes with multiple deep relations).
   * 
   * Callers of this method should call flush() on the manager for pending writes
   * to relations passed for population to be visible in the loaded entities.
   */
  async findByIdsWithSplitPopulate(
    productIds: string[],
    relations: string[],
    context: Context = {}
  ): Promise<InferEntityType<typeof Product>[]> {
    if (!productIds.length) {
      return []
    }
    const manager = super.getActiveManager<SqlEntityManager>(context)
    const products = await manager.find<InferEntityType<typeof Product>>(
      Product.name,
      { id: productIds },
      { limit: productIds.length, refresh: true } as any
    )
    // `refresh: true` ensures that if the entities are already in the identity
    // map (e.g. created earlier in the same transaction), their collections
    // are re-hydrated from the DB instead of returning stale empty ones.
    for (const relation of relations) {
      await (manager as any).populate(products, [relation], { refresh: true })
    }
    return products
  }

  /**
   * In order to be able to have a strict not in categories, and prevent a product
   * to be return in the case it also belongs to other categories, we need to
   * first find all products that are in the categories, and then exclude them
   */
  protected async mutateNotInCategoriesConstraints(
    findOptions: DAL.FindOptions<typeof Product> = {
      where: {},
    },
    context: Context = {}
  ): Promise<void> {
    const manager = this.getActiveManager<SqlEntityManager>(context)

    if (
      "categories" in findOptions.where &&
      findOptions.where.categories?.id?.["$nin"]
    ) {
      const productsInCategories = await manager.find(
        this.entity,
        {
          categories: {
            id: { $in: findOptions.where.categories.id["$nin"] },
          },
        },
        {
          fields: ["id"],
        }
      )

      const productIds = productsInCategories.map((product) => product.id)

      if (productIds.length) {
        findOptions.where.id = { $nin: productIds }
        delete findOptions.where.categories?.id

        if (Object.keys(findOptions.where.categories).length === 0) {
          delete findOptions.where.categories
        }
      }
    }
  }

  /**
   * Checks if any variants of products use the specified option values.
   * Queries the product_variant_option pivot table directly in bulk.
   *
   * @param pairs - Array of { productId, optionValueIds } pairs to check
   * @param context - The context
   * @returns Map keyed by `${productId}_${valueId}` with arrays of variant info (id and title) that use those values
   */
  async checkVariantsUsingOptionValues(
    pairs: Array<{ productId: string; optionValueIds: string[] }> = [],
    context: Context = {}
  ): Promise<
    Map<
      string,
      Array<{ variant_id: string; title: string | null; product_id: string }>
    >
  > {
    if (pairs.length === 0) {
      return new Map()
    }

    const validPairs = pairs.filter((p) => p.optionValueIds.length > 0)
    if (validPairs.length === 0) {
      return new Map()
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    // Use the transaction-bound knex so we see writes made earlier in the
    // same transaction (e.g. pivot rows just inserted by another service call).
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const allProductIds = [...new Set(validPairs.map((p) => p.productId))]
    const allValueIds = [
      ...new Set(validPairs.flatMap((p) => p.optionValueIds)),
    ]

    const result = await knex
      .select(
        "pvo.variant_id",
        "pv.title",
        "pv.product_id",
        "pvo.option_value_id"
      )
      .distinct()
      .from("product_variant_option as pvo")
      .innerJoin("product_variant as pv", "pv.id", "pvo.variant_id")
      .whereIn("pv.product_id", allProductIds)
      .whereNull("pv.deleted_at")
      .whereIn("pvo.option_value_id", allValueIds)

    const resultMap = new Map<
      string,
      Array<{ variant_id: string; title: string | null; product_id: string }>
    >()

    for (const row of result) {
      const key = `${row.product_id}_${row.option_value_id}`
      if (!resultMap.has(key)) {
        resultMap.set(key, [])
      }
      resultMap.get(key)!.push({
        variant_id: row.variant_id,
        title: row.title,
        product_id: row.product_id,
      })
    }

    return resultMap
  }

  /**
   * Checks if product options can be deleted.
   * An option cannot be deleted if there are non-deleted products using it.
   *
   * @param optionIds - Array of option IDs to check
   * @param context - The context
   * @returns true if all options can be deleted, false if any cannot be deleted
   */
  async canDeleteProductOption(
    optionIds: string[],
    context: Context = {}
  ): Promise<boolean> {
    if (!optionIds.length) {
      return true
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    // Use the transaction-bound knex so we see writes made earlier in the
    // same transaction (e.g. pivot rows just inserted by another service call).
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const blockingOptions = await knex
      .select("ppo.product_option_id")
      .from("product_product_option as ppo")
      .innerJoin("product as p", "p.id", "ppo.product_id")
      .innerJoin("product_option as po", "po.id", "ppo.product_option_id")
      .whereIn("ppo.product_option_id", optionIds)
      .whereNull("ppo.deleted_at")
      .whereNull("p.deleted_at") // <- allow soft deleting an option that is associated with a soft deleted product
      .whereNull("po.deleted_at")
      .limit(1)

    return !blockingOptions.length
  }

  /**
   * Checks whether product options can be assigned to products.
   *
   * Returns conflicting option ids if:
   *    - the option is already assigned to that product
   *    - the option is exclusive and is assigned to another product
   *
   * @param pairs - Array of { productId, optionId } pairs to check
   * @param context - The context
   */
  async canAssignProductOptionToProduct(
    pairs: Array<{ productId: string; optionId: string }> = [],
    context: Context = {}
  ): Promise<{
    exclusiveOptionIds: string[]
    alreadyLinkedOptionIds: string[]
  }> {
    if (!pairs.length) {
      return { exclusiveOptionIds: [], alreadyLinkedOptionIds: [] }
    }

    // Reject duplicate (product, option) pairs within the input itself. Without
    // this check, downstream `INSERT … ON CONFLICT DO NOTHING` silently dedupes
    // the rows and the caller never finds out they double-assigned.
    const seenKeys = new Set<string>()
    const duplicateKeys: string[] = []
    for (const pair of pairs) {
      const key = `${pair.productId}_${pair.optionId}`
      if (seenKeys.has(key)) {
        duplicateKeys.push(key)
      } else {
        seenKeys.add(key)
      }
    }
    if (duplicateKeys.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Duplicate product option assignments are not allowed; remove duplicate pairs: ${duplicateKeys.join(
          ", "
        )}`
      )
    }

    const optionToProductIds = new Map<string, Set<string>>()

    pairs.forEach((pair) => {
      const productIds = optionToProductIds.get(pair.optionId) ?? new Set()
      productIds.add(pair.productId)
      optionToProductIds.set(pair.optionId, productIds)
    })

    const optionIds = [...optionToProductIds.keys()]

    const manager = this.getActiveManager<SqlEntityManager>(context)
    // Use the transaction-bound knex so we see writes made earlier in the
    // same transaction (e.g. pivot rows just inserted by another service call).
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const pairPlaceholders = pairs.map(() => "(?, ?)").join(", ")
    const pairBindings = pairs.flatMap((p) => [p.productId, p.optionId])

    const { rows: alreadyLinkedRows } = await knex.raw(
      `SELECT DISTINCT product_option_id as option_id
       FROM product_product_option
       WHERE (product_id, product_option_id) IN (${pairPlaceholders})
         AND deleted_at IS NULL`,
      pairBindings
    )

    const alreadyLinkedOptionIds = alreadyLinkedRows.map(
      (row: { option_id: string }) => row.option_id
    )

    const { rows: exclusiveConflictRows } = await knex.raw(
      `WITH input_pairs(product_id, option_id) AS (VALUES ${pairPlaceholders})
       SELECT DISTINCT po.id as option_id
       FROM product_option po
       WHERE po.is_exclusive = true
         AND po.id IN (SELECT option_id FROM input_pairs)
         AND (
           (SELECT COUNT(DISTINCT ip.product_id) FROM input_pairs ip WHERE ip.option_id = po.id) > 1
           OR EXISTS (
             SELECT 1 FROM product_product_option ppo
             WHERE ppo.product_option_id = po.id
               AND ppo.deleted_at IS NULL
               AND ppo.product_id NOT IN (SELECT ip.product_id FROM input_pairs ip WHERE ip.option_id = po.id)
           )
         )`,
      pairBindings
    )

    const exclusiveOptionIds = exclusiveConflictRows.map(
      (row: { option_id: string }) => row.option_id
    )

    return {
      exclusiveOptionIds: optionIds.filter((id) =>
        exclusiveOptionIds.includes(id)
      ),
      alreadyLinkedOptionIds: optionIds.filter((id) =>
        alreadyLinkedOptionIds.includes(id)
      ),
    }
  }

  /**
   * Links the images to the variants, keeping the links that already exist.
   */
  async linkImagesToVariants(
    pairs: { variant_id: string; image_id: string }[],
    context: Context = {}
  ): Promise<{ id: string }[]> {
    if (!pairs.length) {
      return []
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    // Insert in a stable order so concurrent calls with the same pairs can't deadlock
    const links = pairs
      .map(({ variant_id, image_id }) => ({
        id: generateEntityId(undefined, "pvpi"),
        variant_id,
        image_id,
      }))
      .sort((a, b) =>
        `${a.variant_id}:${a.image_id}` < `${b.variant_id}:${b.image_id}`
          ? -1
          : 1
      )

    await knex("product_variant_product_image")
      .insert(links)
      .onConflict()
      .ignore()

    return await knex("product_variant_product_image")
      .select("id")
      .whereIn(
        ["variant_id", "image_id"],
        pairs.map(({ variant_id, image_id }) => [variant_id, image_id])
      )
      .whereNull("deleted_at")
  }

  /**
   * Returns the IDs of the products' images that aren't linked to any variant.
   */
  async getGeneralImageIds(
    productIds: string[],
    context: Context = {}
  ): Promise<string[]> {
    if (!productIds.length) {
      return []
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const rows = await knex("image")
      .select("image.id")
      .whereIn("image.product_id", productIds)
      .whereNull("image.deleted_at")
      .whereNotExists(
        knex("product_variant_product_image as link")
          .select(knex.raw("1"))
          .join("product_variant as variant", "variant.id", "link.variant_id")
          .whereRaw("link.image_id = image.id")
          .whereNull("link.deleted_at")
          .whereNull("variant.deleted_at")
      )

    return rows.map((row) => row.id)
  }

  async getOptionIdsByProductIds(
    productIds: string[],
    context: Context = {}
  ): Promise<Map<string, Set<string>>> {
    const optionIdsByProduct = new Map<string, Set<string>>()

    if (!productIds.length) {
      return optionIdsByProduct
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const rows = await knex("product_product_option")
      .select("product_id", "product_option_id")
      .whereIn("product_id", productIds)
      .whereNull("deleted_at")

    rows.forEach((row) => {
      if (!optionIdsByProduct.has(row.product_id)) {
        optionIdsByProduct.set(row.product_id, new Set())
      }
      optionIdsByProduct.get(row.product_id)!.add(row.product_option_id)
    })

    return optionIdsByProduct
  }

  async getOptionValueIdsByProductIds(
    productIds: string[],
    context: Context = {}
  ): Promise<Map<string, Set<string>>> {
    const allowedValueIdsByProduct = new Map<string, Set<string>>()

    if (!productIds.length) {
      return allowedValueIdsByProduct
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    // Use the transaction-bound knex so we see pivot rows written earlier in
    // the same transaction (e.g. by addProductOptionToProduct_).
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const rows = await knex("product_product_option_value as ppov")
      .select("ppo.product_id", "ppov.product_option_value_id")
      .innerJoin("product_product_option as ppo", function (this: any) {
        this.on("ppo.id", "ppov.product_product_option_id").andOnNull(
          "ppo.deleted_at"
        )
      })
      .whereIn("ppo.product_id", productIds)
      .whereNull("ppov.deleted_at")

    rows.forEach((row) => {
      if (!allowedValueIdsByProduct.has(row.product_id)) {
        allowedValueIdsByProduct.set(row.product_id, new Set())
      }
      allowedValueIdsByProduct
        .get(row.product_id)!
        .add(row.product_option_value_id)
    })

    return allowedValueIdsByProduct
  }

  /**
   * Returns, for each product, the position of its linked options and of the
   * option values it links, keyed by option id and option value id.
   *
   * Options are ordered by the rank of their link to the product, and values by
   * their own rank (unranked values last). Ties fall back to creation order.
   * Only values linked to the product are part of the result.
   */
  async getOptionOrderByProductIds(
    productIds: string[],
    context: Context = {}
  ): Promise<Map<string, ProductOptionOrder>> {
    const orderByProduct = new Map<string, ProductOptionOrder>()

    if (!productIds.length) {
      return orderByProduct
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    // Use the transaction-bound knex so we see pivot rows written earlier in
    // the same transaction (e.g. by addProductOptionToProduct_).
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    const rows: {
      product_id: string
      product_option_id: string
      product_option_value_id: string | null
    }[] = await knex("product_product_option as ppo")
      .select(
        "ppo.product_id",
        "ppo.product_option_id",
        "ppov.product_option_value_id"
      )
      .leftJoin("product_product_option_value as ppov", function (this: any) {
        this.on("ppov.product_product_option_id", "ppo.id").andOnNull(
          "ppov.deleted_at"
        )
      })
      .leftJoin(
        "product_option_value as pov",
        "pov.id",
        "ppov.product_option_value_id"
      )
      .whereIn("ppo.product_id", productIds)
      .whereNull("ppo.deleted_at")
      .orderByRaw(
        "ppo.rank asc, ppo.created_at asc, ppo.id asc, pov.rank asc nulls last, pov.created_at asc, pov.id asc"
      )

    rows.forEach((row, position) => {
      if (!orderByProduct.has(row.product_id)) {
        orderByProduct.set(row.product_id, {
          options: new Map(),
          values: new Map(),
        })
      }

      const order = orderByProduct.get(row.product_id)!

      if (!order.options.has(row.product_option_id)) {
        order.options.set(row.product_option_id, position)
      }

      if (row.product_option_value_id) {
        order.values.set(row.product_option_value_id, position)
      }
    })

    return orderByProduct
  }

  /**
   * Returns every non-deleted variant of the given products together with the
   * option values it is built on, keyed by product id then variant id.
   */
  async getVariantOptionValuesByProductIds(
    productIds: string[],
    context: Context = {}
  ): Promise<
    Map<string, Map<string, { title: string | null; valueIds: Set<string> }>>
  > {
    const variantsByProduct = new Map<
      string,
      Map<string, { title: string | null; valueIds: Set<string> }>
    >()

    if (!productIds.length) {
      return variantsByProduct
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    // Use the transaction-bound knex so we see pivot rows written earlier in
    // the same transaction.
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    // Left join so a variant with no options at all still shows up — it takes
    // part in the option-combination uniqueness check like any other.
    const rows: Array<{
      variant_id: string
      title: string | null
      product_id: string
      option_value_id: string | null
    }> = await knex
      .select(
        "pv.id as variant_id",
        "pv.title",
        "pv.product_id",
        "pvo.option_value_id"
      )
      .from("product_variant as pv")
      .leftJoin("product_variant_option as pvo", "pvo.variant_id", "pv.id")
      .whereIn("pv.product_id", productIds)
      .whereNull("pv.deleted_at")

    for (const row of rows) {
      if (!variantsByProduct.has(row.product_id)) {
        variantsByProduct.set(row.product_id, new Map())
      }

      const productVariants = variantsByProduct.get(row.product_id)!

      if (!productVariants.has(row.variant_id)) {
        productVariants.set(row.variant_id, {
          title: row.title,
          valueIds: new Set(),
        })
      }

      if (row.option_value_id) {
        productVariants.get(row.variant_id)!.valueIds.add(row.option_value_id)
      }
    }

    return variantsByProduct
  }

  /**
   * Drops the given option values off the given variants. product_variant_option
   * is a plain pivot with no deleted_at, so the rows are deleted outright.
   */
  async detachOptionValuesFromVariants(
    variantIds: string[],
    optionValueIds: string[],
    context: Context = {}
  ): Promise<void> {
    if (!variantIds.length || !optionValueIds.length) {
      return
    }

    const manager = this.getActiveManager<SqlEntityManager>(context)
    const knex = manager.getTransactionContext() ?? manager.getKnex()

    await knex("product_variant_option")
      .whereIn("variant_id", variantIds)
      .whereIn("option_value_id", optionValueIds)
      .delete()
  }
}
