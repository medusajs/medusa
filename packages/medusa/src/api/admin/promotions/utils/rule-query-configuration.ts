import type { PolicyResourceValue } from "@medusajs/framework/types"

export type RuleQueryConfiguration = {
  entryPoint: string
  labelAttr: string
  valueAttr: string
  /**
   * Builds the label from more than `labelAttr`, when it alone can't tell
   * two values apart. `fields` are retrieved in addition to the label and
   * value attributes.
   */
  labelFormatter?: {
    fields: string[]
    format: (row: Record<string, any>) => string
  }
  /**
   * RBAC resource the actor must be able to read to see the attribute, its
   * value options, and the promotion rules that use it. Set for entities
   * whose data is sensitive, like customers.
   */
  readPolicyResource?: PolicyResourceValue
}

export const ruleQueryConfigurations: Record<string, RuleQueryConfiguration> = {
  region: {
    entryPoint: "region",
    labelAttr: "name",
    valueAttr: "id",
  },
  currency_code: {
    entryPoint: "currency",
    labelAttr: "name",
    valueAttr: "code",
  },
  customer_group: {
    entryPoint: "customer_group",
    labelAttr: "name",
    valueAttr: "id",
  },
  customer: {
    entryPoint: "customer",
    labelAttr: "email",
    valueAttr: "id",
    labelFormatter: {
      fields: ["first_name", "last_name", "has_account"],
      format: formatCustomerLabel,
    },
    readPolicyResource: "customer",
  },
  sales_channel: {
    entryPoint: "sales_channel",
    labelAttr: "name",
    valueAttr: "id",
  },
  country: {
    entryPoint: "country",
    labelAttr: "display_name",
    valueAttr: "iso_2",
  },
  product: {
    entryPoint: "product",
    labelAttr: "title",
    valueAttr: "id",
  },
  product_category: {
    entryPoint: "product_category",
    labelAttr: "name",
    valueAttr: "id",
  },
  product_collection: {
    entryPoint: "product_collection",
    labelAttr: "title",
    valueAttr: "id",
  },
  product_type: {
    entryPoint: "product_type",
    labelAttr: "value",
    valueAttr: "id",
  },
  product_tag: {
    entryPoint: "product_tag",
    labelAttr: "value",
    valueAttr: "id",
  },
  shipping_option_type: {
    entryPoint: "shipping_option_type",
    labelAttr: "label",
    valueAttr: "id",
  },
}

export const getRuleValueFields = (
  queryConfig: RuleQueryConfiguration
): string[] => [
  queryConfig.labelAttr,
  queryConfig.valueAttr,
  ...(queryConfig.labelFormatter?.fields ?? []),
]

export const getRuleValueLabel = (
  queryConfig: RuleQueryConfiguration,
  row: Record<string, any>
): string =>
  queryConfig.labelFormatter?.format(row) ?? row[queryConfig.labelAttr]

/**
 * A customer's email is only unique per `has_account`, so a guest and a
 * registered customer can share it: the label says which one has no account.
 * e.g. `jane@example.com (Jane Doe, no account)`.
 */
function formatCustomerLabel(row: Record<string, any>): string {
  const details = [
    [row.first_name, row.last_name].filter(Boolean).join(" "),
    row.has_account ? "" : "no account",
  ].filter(Boolean)
  const identifier = row.email ?? row.id

  return details.length ? `${identifier} (${details.join(", ")})` : identifier
}
