import {
  FindConfig,
  QueryConfig,
  RbacContext,
  RequestQueryFields,
} from "@medusajs/types"
import { MedusaModule } from "@medusajs/modules-sdk"
import {
  buildOrder,
  ContainerRegistrationKeys,
  isDefined,
  isPresent,
  MedusaError,
  Modules,
  pickDeep,
  promiseAll,
  stringToSelectRelationObject,
} from "@medusajs/utils"
import { listRolePermissions } from "../../policies/has-permission"
import { AuthContext, MedusaRequest } from "../types"
import {
  AllowedFieldFilter,
  DisallowedFieldFilter,
  FieldParser,
  IFieldFilter,
  RestrictedFieldFilter,
} from "./field-filtering"
import { RBACFieldFilter } from "./policies/rbac-field-filter"
import { resolveRoles } from "./resolve-roles"

export function pickByConfig<TModel>(
  obj: TModel | TModel[],
  config: FindConfig<TModel>
): Partial<TModel> | Partial<TModel>[] {
  const fields = [...(config.select ?? []), ...(config.relations ?? [])]

  if (fields.length) {
    if (Array.isArray(obj)) {
      return obj.map((o) => pickDeep(o as object, fields as string[]))
    } else {
      return pickDeep(obj as object, fields as string[])
    }
  }
  return obj
}

export async function prepareListQuery<T extends RequestQueryFields, TEntity>(
  validated: T,
  queryConfig: QueryConfig<TEntity> & { restricted?: string[] } = {},
  req?: MedusaRequest & {
    auth_context?: AuthContext
    rbac_context?: RbacContext
  }
) {
  const {
    allowed = [],
    restricted = [],
    disallowed = [],
    defaults = [],
    defaultLimit = 50,
    isList,
    entity,
  } = queryConfig
  const {
    order,
    fields,
    limit = defaultLimit,
    offset = 0,
    with_deleted,
  } = validated

  const parsedFields = FieldParser.parse(fields, defaults as string[])
  const { fields: allFields, starFields } = parsedFields

  const filters: IFieldFilter[] = []

  if (
    req?.rbac_context?.policies?.length &&
    req?.auth_context &&
    entity &&
    MedusaModule.isInstalled(Modules.RBAC)
  ) {
    filters.push(
      new RBACFieldFilter({
        getPermissions: async () =>
          req.rbac_context?.permissions ??
          listRolePermissions({
            roles:
              req.rbac_context?.role_ids ??
              (await resolveRoles({
                authContext: req.auth_context!,
                container: req.scope,
                scope: req.rbac_context?.scope,
              })),
            container: req.scope,
          }),
        container: req.scope,
      })
    )
  }

  if (allowed.length) {
    filters.push(new AllowedFieldFilter({ allowed }))
  } else if (restricted.length) {
    filters.push(new RestrictedFieldFilter({ restricted }))
  }

  const notAllowedArrays = await promiseAll(
    filters.map((f) =>
      f.getNotAllowedFields({ entity: entity as string, parsedFields })
    )
  )
  const notAllowedFields = [...new Set(notAllowedArrays.flat())]

  notAllowedFields.forEach((field) => {
    allFields.delete(field)
    starFields.delete(field)
  })

  // Disallowed fields are a hard security boundary and are always stripped,
  // independent of any feature flag, so sensitive relations (order, customer,
  // payment, ...) can never be resolved on the configured endpoint.
  if (disallowed.length) {
    const disallowedFields = new DisallowedFieldFilter({
      disallowed,
    }).getNotAllowedFields({ entity: entity as string, parsedFields })

    disallowedFields.forEach((field) => {
      allFields.delete(field)
      starFields.delete(field)
    })
    notAllowedFields.push(...disallowedFields)
  }

  if (notAllowedFields.length && req?.scope) {
    const removedFields = [...new Set(notAllowedFields)].join(", ")
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .debug(
        `Fields removed from the query on ${req.method} ${req.path} because they aren't allowed: ${removedFields}`
      )
  }

  // TODO: maintain backward compatibility, remove in the future
  const { select, relations } = stringToSelectRelationObject(
    Array.from(allFields)
  )

  const allRelations = new Set([...relations, ...Array.from(starFields)])

  // End of expand compatibility

  let orderBy: { [k: symbol]: "DESC" | "ASC" } | undefined = {}
  if (isDefined(order)) {
    let orderField = order
    if (order.startsWith("-")) {
      orderField = order.slice(1)
      orderBy = { [orderField]: "DESC" }
    } else {
      orderBy = { [order]: "ASC" }
    }

    const parsedOrderFields = {
      fields: new Set([orderField]),
      starFields: new Set<string>(),
    }
    const orderFilters = disallowed.length
      ? [...filters, new DisallowedFieldFilter({ disallowed })]
      : filters
    const notAllowedOrderFields = await promiseAll(
      orderFilters.map((f) =>
        f.getNotAllowedFields({
          entity: entity as string,
          parsedFields: parsedOrderFields,
        })
      )
    )

    if (notAllowedOrderFields.flat().length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Order field ${orderField} is not valid`
      )
    }
  }

  const finalOrder = isPresent(orderBy) ? buildOrder(orderBy) : undefined
  return {
    listConfig: {
      select: select.length ? select : undefined,
      relations: Array.from(allRelations),
      skip: offset,
      take: limit,
      order: finalOrder,
      withDeleted: with_deleted,
    },
    remoteQueryConfig: {
      ...(entity ? { entity } : {}),
      // Add starFields that are relations only on which we want all properties with a dedicated format to the remote query
      fields: [
        ...Array.from(allFields),
        ...Array.from(starFields).map((f) => `${f}.*`),
      ],
      pagination: isList
        ? {
            skip: offset,
            take: limit,
            order: finalOrder,
          }
        : {},
      withDeleted: with_deleted,
    },
  }
}

export async function prepareRetrieveQuery<
  T extends RequestQueryFields,
  TEntity,
>(
  validated: T,
  queryConfig?: QueryConfig<TEntity> & { restricted?: string[] },
  req?: MedusaRequest & {
    auth_context?: AuthContext
    rbac_context?: RbacContext
  }
) {
  const { listConfig, remoteQueryConfig } = await prepareListQuery(
    validated,
    queryConfig,
    req
  )

  return {
    retrieveConfig: {
      select: listConfig.select,
      relations: listConfig.relations,
    },
    remoteQueryConfig: {
      fields: remoteQueryConfig.fields,
      pagination: {},
      withDeleted: remoteQueryConfig.withDeleted,
    },
  }
}
