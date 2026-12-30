import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils"

export const refetchCategory = async (
  categoryId: string,
  scope: MedusaContainer,
  fields: string[],
  filterableFields: Record<string, any> = {}
) => {
  const remoteQuery = scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY)
  const queryObject = remoteQueryObjectFromString({
    entryPoint: "product_category",
    variables: {
      filters: { ...filterableFields, id: categoryId },
    },
    fields: fields,
  })

  const categories = await remoteQuery(queryObject)
  return categories[0]
}

const CATEGORY_RELATIONS = ["parent_category", "category_children"]

export const addNestedCategoryVisibilityFields = (
  fields: string[],
  rootRelations: string[] = CATEGORY_RELATIONS
) => {
  for (const field of [...fields]) {
    let path = ""

    for (const segment of field.split(".")) {
      const relations = path ? CATEGORY_RELATIONS : rootRelations

      if (!relations.includes(segment)) {
        break
      }

      path = path ? `${path}.${segment}` : segment

      for (const visibilityField of [
        `${path}.is_internal`,
        `${path}.is_active`,
      ]) {
        if (!fields.includes(visibilityField)) {
          fields.push(visibilityField)
        }
      }
    }
  }
}

// Unrequested relations can come back as ORM placeholders without the flags,
// so only categories known to be hidden are removed.
export const isHiddenCategory = (category) =>
  category.is_internal === true || category.is_active === false

export const removeHiddenNestedCategories = (categories: any[]) => {
  for (const category of categories) {
    if (category.parent_category) {
      if (isHiddenCategory(category.parent_category)) {
        category.parent_category = null
      } else {
        removeHiddenNestedCategories([category.parent_category])
      }
    }

    if (Array.isArray(category.category_children)) {
      category.category_children = category.category_children.filter(
        (child) => !isHiddenCategory(child)
      )
      removeHiddenNestedCategories(category.category_children)
    }
  }
}

export const applyCategoryFilters = (req, res, next) => {
  if (!req.filterableFields) {
    req.filterableFields = {}
  }

  req.filterableFields = {
    ...req.filterableFields,
    is_active: true,
    is_internal: false,
  }

  next()
}
