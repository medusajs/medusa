const OPTION_RELATIONS = ["options", "variants.options"]

/**
 * Whether the relations to load on a product include its options or the
 * option values of its variants, which are returned in the product's option
 * order.
 */
export function hasOptionRelations(relations: Iterable<string>): boolean {
  return [...relations].some((relation) =>
    OPTION_RELATIONS.some(
      (optionRelation) =>
        relation === optionRelation || relation.startsWith(`${optionRelation}.`)
    )
  )
}
