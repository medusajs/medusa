import ts from "typescript"
import {
  API_ROUTE_PARAM_REGEX,
  DOCBLOCK_NEW_LINE,
  SUMMARY_PLACEHOLDER,
} from "../../constants.js"
import pluralize from "pluralize"
import {
  camelToTitle,
  camelToWords,
  kebabToTitle,
  snakeToWords,
  wordsToKebab,
} from "utils"
import { normalizeName } from "../../utils/str-formatting.js"

const singular = pluralize.singular

const ACRONYMS = new Set([
  "api",
  "ean",
  "hs",
  "id",
  "mfa",
  "mid",
  "rbac",
  "sku",
  "upc",
  "url",
])

const ABBREVIATIONS: Record<string, string> = {
  max: "maximum",
  min: "minimum",
  num: "numeric",
}

type TemplateOptions = {
  pluralIndicatorStr?: string
  parentName?: string
  rawParentName?: string
  returnTypeName?: string
}

type KnowledgeBase = {
  startsWith?: string
  endsWith?: string
  exact?: string
  pattern?: RegExp
  template:
    | string
    | ((str: string, options?: TemplateOptions) => string | undefined)
  kind?: ts.SyntaxKind[]
}

export type RetrieveOptions = {
  /**
   * A name that can be of a function, type, etc...
   */
  str: string
  /**
   * Options to pass to the `template` function of a
   * knowledge base item.
   */
  templateOptions?: TemplateOptions
  /**
   * The kind of the associated node.
   */
  kind?: ts.SyntaxKind
}

type RetrieveSymbolOptions = Omit<RetrieveOptions, "str"> & {
  /**
   * The symbol to retrieve the item from the knowledge base.
   */
  symbol: ts.Symbol
}

/**
 * A class that holds common Medusa patterns and acts as a knowledge base for possible summaries/examples/general templates.
 */
class KnowledgeBaseFactory {
  private TYPE_PLACEHOLDER = `{type name}`
  private summaryKnowledgeBase: KnowledgeBase[] = [
    {
      startsWith: "FindConfig",
      template: (str) => {
        const typeArgs = str
          .replace("FindConfig<", "")
          .replace(/>$/, "")
          .split(",")
          .map((part) => camelToWords(normalizeName(part.trim())))
        const typeName =
          typeArgs.length > 0 && typeArgs[0].length > 0
            ? typeArgs[0]
            : this.TYPE_PLACEHOLDER
        return `The configurations determining how the ${typeName} is retrieved. Its properties, such as \`select\` or \`relations\`, accept the ${DOCBLOCK_NEW_LINE}attributes or relations associated with a ${typeName}.`
      },
    },
    {
      startsWith: "Filterable",
      endsWith: "Props",
      template: (str) => {
        return `The filters to apply on the retrieved ${camelToWords(
          normalizeName(str)
        )}s.`
      },
    },
    {
      startsWith: "Create",
      endsWith: "DTO",
      template: (str, options) => {
        const isPlural = this.isTypePlural(options?.pluralIndicatorStr)
        return `The ${camelToWords(normalizeName(str))}${
          isPlural ? "s" : ""
        } to be created.`
      },
    },
    {
      startsWith: "Update",
      endsWith: "DTO",
      template: (str, options) => {
        const isPlural = this.isTypePlural(options?.pluralIndicatorStr)
        return `The attributes to update in the ${camelToWords(
          normalizeName(str)
        )}${isPlural ? "s" : ""}.`
      },
    },
    {
      endsWith: "UpdatableFields",
      template: (str, options) => {
        const isPlural = this.isTypePlural(options?.pluralIndicatorStr)
        return `The attributes to update in the ${camelToWords(
          normalizeName(str)
        )}${isPlural ? "s" : ""}.`
      },
    },
    {
      startsWith: "Upsert",
      endsWith: "DTO",
      template: (str, options) => {
        const isPlural = this.isTypePlural(options?.pluralIndicatorStr)
        return `The attributes in the ${camelToWords(normalizeName(str))}${
          isPlural ? "s" : ""
        } to be created or updated.`
      },
    },
    {
      startsWith: "RestoreReturn",
      template: (_str, options) => {
        return this.replaceTypePlaceholder(
          `Configurations determining which relations to restore along with each of the ${this.TYPE_PLACEHOLDER}. You can pass to its \`returnLinkableKeys\` ${DOCBLOCK_NEW_LINE}property any of the ${this.TYPE_PLACEHOLDER}'s relation attribute names, such as \`{type relation name}\`.`,
          options
        )
      },
    },
    {
      endsWith: "DTO",
      template: (str, options) => {
        const isPlural = this.isTypePlural(options?.pluralIndicatorStr)
        return `The ${camelToWords(normalizeName(str))}${
          isPlural ? "s" : ""
        } details.`
      },
    },
    {
      endsWith: "_id",
      template: (str: string): string => {
        const formatted = snakeToWords(str.replace(/_id$/, ""))

        return `The ID of the associated ${formatted}.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      endsWith: "Id",
      template: (str: string): string => {
        const formatted = camelToWords(str.replace(/Id$/, ""))

        return `The ${formatted}'s ID.`
      },
      kind: [
        ts.SyntaxKind.PropertySignature,
        ts.SyntaxKind.PropertyDeclaration,
        ts.SyntaxKind.Parameter,
      ],
    },
    {
      exact: "id",
      template: (str, options) => {
        if (options?.rawParentName?.startsWith("Filterable")) {
          return `The IDs to filter the ${options?.parentName || `{name}`}s by.`
        }
        const parentName = options?.parentName
          ? options.parentName
          : options?.rawParentName
            ? camelToWords(normalizeName(options.rawParentName))
            : `{name}`
        return `The ID of the ${parentName}.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "ids",
      template: (str, options) => {
        if (options?.rawParentName?.startsWith("Filterable")) {
          return `The IDs to filter the ${options?.parentName || `{name}`} by.`
        }
        const parentName = options?.parentName
          ? options.parentName
          : options?.rawParentName
            ? camelToWords(normalizeName(options.rawParentName))
            : `{name}`
        return `The IDs of the ${parentName}.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "metadata",
      template: "Holds custom data in key-value pairs.",
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "customHeaders",
      template: "Custom headers to attach to the request.",
    },
    {
      startsWith: "I",
      endsWith: "ModuleService",
      template: (str) => {
        const normalizedStr = camelToTitle(normalizeName(str))

        return `The main service interface for the ${normalizedStr} Module.`
      },
    },
    {
      exact: "$eq",
      template: () => {
        return `Find records whose property exactly matches this value.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$ne",
      template: () => {
        return `Find records whose property doesn't matches this value.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$in",
      template: () => {
        return `Find records whose property is within the specified values.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$nin",
      template: () => {
        return `Find records whose property isn't within the specified values.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$like",
      template: () => {
        return `Find records whose property satisfies this like filter. For example, \`My%\`.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$ilike",
      template: () => {
        return `Find records whose property satisfies this [ilike filter](https://www.postgresql.org/docs/current/functions-matching.html). For example, \`My%\`.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$re",
      template: () => {
        return `Find records whose property matches this regular expression pattern.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$contains",
      template: () => {
        return `Find records whose property is an array that has one or more items.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$gt",
      template: () => {
        return `Find records whose property's value is greater than the specified number or date.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$gte",
      template: () => {
        return `Find records whose property's value is greater than or equal to the specified number or date.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$lt",
      template: () => {
        return `Find records whose property's value is less than the specified number or date.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
    {
      exact: "$lte",
      template: () => {
        return `Find records whose property's value is less than or equal to the specified number or date.`
      },
      kind: [ts.SyntaxKind.PropertySignature],
    },
  ]
  /**
   * Summaries of object properties that aren't booleans or relations.
   */
  private propertySummaryKnowledgeBase: KnowledgeBase[] = [
    {
      // for example, starts_at and expires_at
      pattern: /^[a-z]+s_at$/,
      template: (str, options) =>
        `The date the ${options?.parentName} ${str.replace(/_at$/, "")}.`,
    },
    {
      // for example, canceled_at and last_used_at
      pattern: /ed_at$/,
      template: (str, options) =>
        `The date the ${options?.parentName} was ${snakeToWords(
          str.replace(/_at$/, "")
        )}.`,
    },
    {
      // for example, marked_shipped_by
      pattern: /^marked_[a-z]+_by$/,
      template: (str, options) =>
        `The ID of the user that marked the ${options?.parentName} as ${str
          .replace(/^marked_/, "")
          .replace(/_by$/, "")}.`,
    },
    {
      // for example, created_by
      pattern: /^[a-z]+ed_by$/,
      template: (str, options) =>
        `The ID of the user that ${str.replace(/_by$/, "")} the ${
          options?.parentName
        }.`,
    },
    {
      // for example, rules_count
      pattern: /_count$/,
      template: (str, options) =>
        `The number of ${pluralize(
          snakeToWords(str.replace(/_count$/, ""))
        )} of the ${options?.parentName}.`,
    },
    {
      // for example, a line item's product_title and variant_sku
      pattern:
        /^(product|variant)_(title|subtitle|description|type|collection|handle|sku|barcode|option_values)$/,
      template: (str, options) => {
        const [relation, ...property] = str.split("_")
        if (options?.parentName?.includes(relation)) {
          return
        }

        return `The ${this.formatWords(property.join(" "))} of the ${
          options?.parentName
        }'s ${relation}.`
      },
    },
    {
      exact: "external_id",
      template: (_str, options) =>
        `The ID of the ${options?.parentName} in an external system.`,
    },
    {
      exact: "display_id",
      template: (_str, options) =>
        `The display ID of the ${options?.parentName}.`,
    },
    {
      exact: "reference",
      template: (_str, options) =>
        `The type of record that the ${options?.parentName} references.`,
    },
    {
      exact: "reference_id",
      template: (_str, options) =>
        `The ID of the record that the ${options?.parentName} references.`,
    },
    {
      exact: "country_code",
      template: (_str, options) =>
        `The ISO 2 country code of the ${options?.parentName}. For example, \`us\`.`,
    },
    {
      exact: "currency_code",
      template: (_str, options) =>
        `The ISO 3 currency code of the ${options?.parentName}. For example, \`usd\`.`,
    },
    {
      exact: "iso_2",
      template: (_str, options) =>
        `The two-letter ISO code of the ${options?.parentName}.`,
    },
    {
      exact: "iso_3",
      template: (_str, options) =>
        `The three-letter ISO code of the ${options?.parentName}.`,
    },
    {
      exact: "address_1",
      template: (_str, options) =>
        `The first line of the ${options?.parentName}.`,
    },
    {
      exact: "address_2",
      template: (_str, options) =>
        `The second line of the ${options?.parentName}.`,
    },
    {
      exact: "phone",
      template: (_str, options) =>
        `The phone number of the ${options?.parentName}.`,
    },
    {
      exact: "thumbnail",
      template: (_str, options) =>
        `The URL of the ${options?.parentName}'s thumbnail.`,
    },
    {
      exact: "compare_at_unit_price",
      template: (_str, options) =>
        `The original unit price of the ${options?.parentName} before a promotion or sale.`,
    },
    {
      exact: "used",
      template: (_str, options) =>
        `How much of the ${options?.parentName} has been used.`,
    },
    {
      exact: "redacted",
      template: (_str, options) =>
        `The redacted form of the ${options?.parentName}.`,
    },
  ]
  /**
   * Summaries of boolean object properties.
   */
  private booleanSummaryKnowledgeBase: KnowledgeBase[] = [
    {
      exact: "allow_backorder",
      template: (_str, options) =>
        `Whether backorders are allowed for the ${options?.parentName}.`,
    },
    {
      exact: "manage_inventory",
      template: (_str, options) =>
        `Whether inventory is managed for the ${options?.parentName}.`,
    },
    {
      exact: "automatic_taxes",
      template: (_str, options) =>
        `Whether taxes are calculated automatically for the ${options?.parentName}.`,
    },
    {
      exact: "no_notification",
      template: (_str, options) =>
        `Whether notifications are disabled for the ${options?.parentName}.`,
    },
    {
      exact: "is_giftcard",
      template: (_str, options) =>
        `Whether the ${options?.parentName} is a gift card.`,
    },
    {
      // for example, is_default_shipping
      pattern: /^is_default_/,
      template: (str, options) =>
        `Whether the ${options?.parentName} is the default for ${snakeToWords(
          str.replace(/^is_default_/, "")
        )}.`,
    },
    {
      // for example, is_default and is_system_default
      pattern: /^is_([a-z]+_)*default$/,
      template: (str, options) =>
        `Whether the ${options?.parentName} is the ${snakeToWords(
          str.replace(/^is_/, "")
        )}.`,
    },
    {
      // for example, is_custom_price
      pattern: /^is_custom_/,
      template: (str, options) =>
        `Whether the ${options?.parentName} has a ${snakeToWords(
          str.replace(/^is_/, "")
        )}.`,
    },
    {
      // for example, has_account
      pattern: /^has_/,
      template: (str, options) => {
        const name = snakeToWords(str.replace(/^has_/, ""))
        if (pluralize.isPlural(name)) {
          return `Whether the ${options?.parentName} has ${name}.`
        }

        const article = /^[aeiou]/.test(name) ? "an" : "a"

        return `Whether the ${options?.parentName} has ${article} ${name}.`
      },
    },
    {
      // for example, accepted and discountable
      pattern: /^[a-z]+(ed|able)$/,
      template: (str, options) =>
        `Whether the ${options?.parentName} is ${str}.`,
    },
  ]
  private functionSummaryKnowledgeBase: KnowledgeBase[] = [
    {
      startsWith: "listAndCount",
      template: (str) => {
        const { pluralName } = this.getPluralConfigForFunction({
          str,
          replacement: "listAndCount",
        })
        return `retrieves a paginated list of ${pluralName} along with the total count of available ${pluralName} satisfying the provided filters.`
      },
    },
    {
      startsWith: "list",
      template: (str) => {
        const { pluralName } = this.getPluralConfigForFunction({
          str,
          replacement: "list",
        })
        return `retrieves a paginated list of ${pluralName} based on optional filters and configuration.`
      },
    },
    {
      startsWith: "retrieve",
      template: (str) => {
        const { singularName } = this.getPluralConfigForFunction({
          str,
          replacement: "retrieve",
        })
        return `retrieves a ${singularName} by its ID.`
      },
    },
    {
      startsWith: "create",
      template: (str, options) => {
        const { article, isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "create",
            options,
          })
        return `creates${article} ${isPlural ? pluralName : singularName}.`
      },
    },
    {
      startsWith: "delete",
      template: (str, options) => {
        const { article, isPlural, pronoun, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "delete",
            options,
          })
        return `deletes${article} ${
          isPlural ? pluralName : singularName
        } by ${pronoun} ID${isPlural ? "s" : ""}.`
      },
    },
    {
      startsWith: "update",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "update",
            options,
          })
        return `updates${isPlural ? "" : " an"} existing ${
          isPlural ? pluralName : singularName
        }.`
      },
    },
    {
      startsWith: "softDelete",
      template: (str, options) => {
        const { article, pronoun, isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "softDelete",
            options,
          })
        return `soft deletes${article} ${
          isPlural ? pluralName : singularName
        } by ${pronoun} ID${isPlural ? "s" : ""}.`
      },
    },
    {
      startsWith: "restore",
      template: (str, options) => {
        const { pronoun, isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "restore",
            options,
          })
        return `restores${isPlural ? "" : " a"} soft deleted ${
          isPlural ? pluralName : singularName
        } by ${pronoun} ID${isPlural ? "s" : ""}.`
      },
    },
    {
      startsWith: "upsert",
      template: (str, options) => {
        const { article, isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "upsert",
            options,
          })
        return `updates or creates${article} ${
          isPlural ? pluralName : singularName
        } if ${isPlural ? "they don't" : "it doesn't"} exist.`
      },
    },
  ]
  private functionReturnKnowledgeBase: KnowledgeBase[] = [
    {
      startsWith: "listAndCount",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "listAndCount",
            options,
          })
        return `The list of ${
          isPlural ? pluralName : singularName
        } along with their total count.`
      },
    },
    {
      startsWith: "list",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "list",
            options,
          })
        return `The list of ${isPlural ? pluralName : singularName}.`
      },
    },
    {
      startsWith: "retrieve",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "retrieve",
            options,
          })
        return `The retrieved ${isPlural ? pluralName : singularName}.`
      },
    },
    {
      startsWith: "create",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "create",
            options,
          })
        return `The created ${isPlural ? pluralName : singularName}.`
      },
    },
    {
      startsWith: "update",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "update",
            options,
          })
        return `The updated ${isPlural ? pluralName : singularName}.`
      },
    },
    {
      startsWith: "upsert",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "upsert",
            options,
          })
        return `The created or updated ${isPlural ? pluralName : singularName}.`
      },
    },
    {
      startsWith: "softDelete",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "softDelete",
            options,
          })
        return `An object whose keys are of the format \`{camel_case_data_model}_id\` and values are arrays of IDs of soft-deleted ${
          isPlural ? pluralName : singularName
        }`
      },
    },
    {
      startsWith: "restore",
      template: (str, options) => {
        const { isPlural, singularName, pluralName } =
          this.getPluralConfigForFunction({
            str,
            replacement: "restore",
            options,
          })
        return `An object whose keys are of the format \`{camel_case_data_model}_id\` and values are arrays of IDs of restored ${
          isPlural ? pluralName : singularName
        }`
      },
    },
  ]
  private oasDescriptionKnowledgeBase: KnowledgeBase[] = [
    {
      exact: "additional_data",
      template:
        "Pass additional custom data to the API route. This data is passed to the underlying workflow under the `additional_data` parameter.",
    },
    {
      exact: "object",
      template: (_, options) => {
        if (!options?.rawParentName?.includes("DeleteResponse")) {
          return
        }

        return "The name of the deleted object."
      },
    },
    {
      exact: "deleted",
      template: (_, options) => {
        if (
          !options?.rawParentName?.includes("DeleteResponse") ||
          !options.parentName
        ) {
          return
        }

        return `Whether the ${singular(options.parentName)} was deleted.`
      },
    },
    {
      exact: "$eq",
      template: `Filter by an exact match.`,
    },
    {
      exact: "$ne",
      template: `Filter by values not equal to this parameter.`,
    },
    {
      exact: "$in",
      template: `Filter by values in this array.`,
    },
    {
      exact: "$nin",
      template: `Filter by values not in this array.`,
    },
    {
      exact: "$not",
      template: `Filter by values not matching the conditions in this parameter.`,
    },
    {
      exact: "$gt",
      template: `Filter by values greater than this parameter. Useful for numbers and dates only.`,
    },
    {
      exact: "$gte",
      template: `Filter by values greater than or equal to this parameter. Useful for numbers and dates only.`,
    },
    {
      exact: "$lt",
      template: `Filter by values less than this parameter. Useful for numbers and dates only.`,
    },
    {
      exact: "$lte",
      template: `Filter by values less than or equal to this parameter. Useful for numbers and dates only.`,
    },
    {
      exact: "$like",
      template: "Apply a `like` filter. Useful for strings only.",
    },
    {
      exact: "$re",
      template: "Apply a regex filter. Useful for strings only.",
    },
    {
      exact: "$ilike",
      template:
        "Apply a case-insensitive `like` filter. Useful for strings only.",
    },
    {
      exact: "$fulltext",
      template: "Filter to apply on full-text properties.",
    },
    {
      exact: "$overlap",
      template:
        "Filter arrays that have overlapping values with this parameter.",
    },
    {
      exact: "$contains",
      template:
        "Filter arrays that contain some of the values of this parameter.",
    },
    {
      exact: "$contained",
      template: "Filter arrays that contain all values of this parameter.",
    },
    {
      exact: "$exists",
      template:
        "Filter by whether a value for this parameter exists (not `null`).",
    },
    {
      pattern: /.*/,
      template(str, options) {
        if (!options?.parentName) {
          return
        }

        const formattedName = str === "id" ? "ID" : snakeToWords(str)
        const formattedParentName = pluralize.singular(
          snakeToWords(options.parentName)
        )

        if (formattedName === formattedParentName) {
          return `The ${formattedParentName}'s details.`
        }

        return `The ${formattedParentName}'s ${formattedName}.`
      },
    },
  ]

  /**
   * Tries to find in a specified knowledge base a template relevant to the specified name.
   *
   * @returns {string | undefined} The matching knowledge base template, if found.
   */
  private tryToFindInKnowledgeBase({
    str,
    knowledgeBase,
    templateOptions,
    kind,
  }: RetrieveOptions & {
    /**
     * A knowledge base to search in.
     */
    knowledgeBase: KnowledgeBase[]
  }): string | undefined {
    const foundItem = knowledgeBase.find((item) => {
      if (item.exact) {
        return str === item.exact
      }

      if (item.pattern) {
        return item.pattern.test(str)
      }

      if (item.kind?.length && (!kind || !item.kind.includes(kind))) {
        return false
      }

      if (item.startsWith && item.endsWith) {
        return str.startsWith(item.startsWith) && str.endsWith(item.endsWith)
      }

      if (item.startsWith) {
        return str.startsWith(item.startsWith)
      }

      return item.endsWith ? str.endsWith(item.endsWith) : false
    })

    if (!foundItem) {
      return
    }

    return typeof foundItem.template === "string"
      ? foundItem?.template
      : foundItem?.template(str, templateOptions)
  }

  /**
   * This method replaces uses of {@link TYPE_PLACEHOLDER} with the normalized parent name, if provided.
   *
   * @param str - The string to normalize
   * @param options - The template options
   * @returns The normalized string
   */
  private replaceTypePlaceholder(
    str: string,
    options?: TemplateOptions
  ): string {
    const typeName = options?.rawParentName
      ? camelToWords(normalizeName(options.rawParentName))
      : this.TYPE_PLACEHOLDER

    return str.replaceAll(this.TYPE_PLACEHOLDER, typeName)
  }

  /**
   * This method retrieves plural configuration for Medusa service's functions.
   *
   * @param param0 - The function's input.
   * @returns The plural configurations.
   */
  private getPluralConfigForFunction({
    str,
    replacement,
    options,
  }: {
    str: string
    replacement: string
    options?: TemplateOptions
  }): {
    isPlural: boolean
    typeName: string
    singularName: string
    pluralName: string
    article: string
    pronoun: string
  } {
    const isPlural = this.isTypePlural(options?.pluralIndicatorStr)
    const typeName = camelToWords(str.replace(replacement, ""))
    const singularName = singular(typeName)
    const pluralName = pluralize(typeName)
    const singularArticle = /^[aeiou]/.test(singularName) ? " an" : " a"
    const article = isPlural ? "" : singularArticle
    const pronoun = isPlural ? "their" : "its"

    return {
      isPlural,
      typeName,
      singularName,
      pluralName,
      article,
      pronoun,
    }
  }

  /**
   * Checks whether a type should be handled as a plural. Typically used with {@link TemplateOptions.pluralIndicatorStr}.
   *
   * @param str - The type string to check.
   * @returns Whether the type is handled as a plural.
   */
  private isTypePlural(str: string | undefined): boolean {
    return str?.endsWith("[]") || false
  }

  /**
   * Tries to retrieve the summary template of a specified type from the {@link summaryKnowledgeBase}.
   *
   * @returns {string | undefined} The matching knowledge base template, if found.
   */
  tryToGetSummary({ str, ...options }: RetrieveOptions): string | undefined {
    const normalizedTypeStr = str.replaceAll("[]", "")
    return this.tryToFindInKnowledgeBase({
      ...options,
      str: normalizedTypeStr,
      knowledgeBase: this.summaryKnowledgeBase,
      templateOptions: {
        pluralIndicatorStr: str,
        ...options.templateOptions,
      },
    })
  }

  /**
   * Tries to retrieve the summary template of a function's symbol from the {@link functionSummaryKnowledgeBase}.
   *
   * @returns {string | undefined} The matching knowledge base template, if found.
   */
  tryToGetFunctionSummary({
    symbol,
    ...options
  }: RetrieveSymbolOptions): string | undefined {
    return this.tryToFindInKnowledgeBase({
      ...options,
      str: symbol.getName(),
      knowledgeBase: this.functionSummaryKnowledgeBase,
    })
  }

  /**
   * Tries to retrieve the return template of a function's symbol from the {@link functionReturnKnowledgeBase}.
   *
   * @returns {string | undefined} The matching knowledge base template, if found.
   */
  tryToGetFunctionReturns({
    symbol,
    ...options
  }: RetrieveSymbolOptions): string | undefined {
    return this.tryToFindInKnowledgeBase({
      ...options,
      str: symbol.getName(),
      knowledgeBase: this.functionReturnKnowledgeBase,
    })
  }

  /**
   * Tries to retrieve the description template of an OAS property from the {@link oasDescriptionKnowledgeBase}.
   *
   * @returns {string | undefined} The matching knowledgebase template, if found.
   */
  tryToGetOasSchemaDescription({
    str,
    ...options
  }: RetrieveOptions): string | undefined {
    const normalizedTypeStr = str.replaceAll("[]", "")
    return this.tryToFindInKnowledgeBase({
      ...options,
      str: normalizedTypeStr,
      knowledgeBase: this.oasDescriptionKnowledgeBase,
    })
  }
  /**
   * Retrieve the summary and description of the OAS.
   *
   * @param param0 - The OAS operation's details.
   * @returns The summary and description.
   */
  tryToGetOasMethodSummaryAndDescription({
    oasPath,
    httpMethod,
    tag,
  }: {
    /**
     * The OAS path.
     */
    oasPath: string
    /**
     * The HTTP method name.
     */
    httpMethod: string
    /**
     * The OAS tag name.
     */
    tag: string
  }): {
    /**
     * The OAS's summary
     */
    summary: string
    /**
     * The OAS's description.
     */
    description: string
  } {
    // reset regex manually
    API_ROUTE_PARAM_REGEX.lastIndex = 0
    const result = {
      summary: SUMMARY_PLACEHOLDER,
      description: SUMMARY_PLACEHOLDER,
    }
    // retrieve different variations of the tag to include in the summary/description
    const lowerTag = tag.toLowerCase()
    const singularLowerTag = pluralize.singular(lowerTag)
    const singularTag = pluralize.singular(tag)

    // check if the OAS operation is performed on a single entity or
    // general entities. If the operation has a path parameter, then it's
    // considered for a single entity.
    const isForSingleEntity = API_ROUTE_PARAM_REGEX.test(oasPath)

    if (isForSingleEntity) {
      // Check whether the OAS operation is applied on a different entity.
      // If the OAS path ends with /batch or a different entity
      // name than the tag name, then it's performed on an entity other than the
      // main entity (the one indicated by the tag), so the summary/description vary
      // slightly.
      const splitOasPath = oasPath
        .replaceAll(API_ROUTE_PARAM_REGEX, "")
        .replace(/\/(batch)*$/, "")
        .split("/")
      const isBulk = oasPath.endsWith("/batch")
      const isOperationOnDifferentEntity =
        wordsToKebab(tag) !== splitOasPath[splitOasPath.length - 1]

      if (isBulk || isOperationOnDifferentEntity) {
        // if the operation is a bulk operation and it ends with a path parameter (after removing the `/batch` part)
        // then the tag name is the targeted entity. Else, it's the last part of the OAS path (after removing the `/batch` part).
        const endingEntityName =
          isBulk && oasPath.endsWith("]/batch")
            ? tag
            : kebabToTitle(splitOasPath[splitOasPath.length - 1])
        // retrieve different formatted versions of the entity name for the summary/description
        const pluralEndingEntityName = pluralize.plural(endingEntityName)
        const singularEndingEntityName = pluralize.singular(endingEntityName)
        const lowerEndingEntityName = pluralEndingEntityName.toLowerCase()
        const singularLowerEndingEntityName =
          singularEndingEntityName.toLowerCase()

        // set the summary/description based on the HTTP method
        if (httpMethod === "get") {
          result.summary = `List ${pluralEndingEntityName}`
          result.description = `Retrieve a list of ${lowerEndingEntityName} in a ${singularLowerTag}. The ${lowerEndingEntityName} can be filtered by fields like FILTER FIELDS. The ${lowerEndingEntityName} can also be paginated.`
        } else if (httpMethod === "post") {
          result.summary = `Add ${
            isBulk ? pluralEndingEntityName : singularEndingEntityName
          } to ${singularTag}`
          result.description = isBulk
            ? `Add a list of ${lowerEndingEntityName} to a ${singularLowerTag}.`
            : `Add a ${singularLowerEndingEntityName} to a ${singularLowerTag}.`
        } else {
          result.summary = `Remove ${
            isBulk ? pluralEndingEntityName : singularEndingEntityName
          } from ${singularTag}`
          result.description = isBulk
            ? `Remove a list of ${lowerEndingEntityName} from a ${singularLowerTag}.`
            : `Remove a ${singularLowerEndingEntityName} from a ${singularLowerTag}.`
        }
      } else {
        // the OAS operation is applied on a single entity that is the main entity (denoted by the tag).
        // retrieve the summary/description based on the HTTP method.
        if (httpMethod === "get") {
          result.summary = `Get a ${singularTag}`
          result.description = `Retrieve a ${singularLowerTag} by its ID. You can expand the ${singularLowerTag}'s relations or select the fields that should be returned.`
        } else if (httpMethod === "post") {
          result.summary = `Update a ${singularTag}`
          result.description = `Update a ${singularLowerTag}'s details.`
        } else {
          result.summary = `Delete a ${singularTag}`
          result.description = `Delete a ${singularLowerTag}.`
        }
      }
    } else {
      // the OAS operation is applied on all entities of the tag in general.
      // retrieve the summary/description based on the HTTP method.
      if (httpMethod === "get") {
        result.summary = `List ${tag}`
        result.description = `Retrieve a list of ${lowerTag}. The ${lowerTag} can be filtered by fields such as \`id\`. The ${lowerTag} can also be sorted or paginated.`
      } else if (httpMethod === "post") {
        result.summary = `Create ${singularTag}`
        result.description = `Create a ${singularLowerTag}.`
      } else {
        result.summary = `Delete ${tag}`
        result.description = `Delete ${tag}`
      }
    }

    return result
  }

  /**
   * Retrieve summary and description for a property of an object, interface, or type.
   *
   * @param param0 - The property's details.
   * @returns The property's summary.
   */
  tryToGetObjectPropertySummary({
    retrieveOptions,
    propertyDetails: { isClassOrInterface, isBoolean, classOrInterfaceName },
  }: {
    /**
     * The options used to retrieve the summary from the knowledge base, if available.
     */
    retrieveOptions: RetrieveOptions
    /**
     * The details of the property.
     */
    propertyDetails: {
      /**
       * Whether the property's value is a class or interface. This applies to all
       * object-like types.
       *
       * If `true`, the property is considered to represent a relationship to another
       * class / interface.
       */
      isClassOrInterface: boolean
      /**
       * Whether the property's value is a boolean
       */
      isBoolean: boolean
      /**
       * The name of the class / interface this property's value is associated to.
       * This is only used if {@link isClassOrInterface} is `true`.
       */
      classOrInterfaceName?: string
    }
  }): string {
    const { str, kind } = retrieveOptions
    const templateOptions = {
      ...retrieveOptions.templateOptions,
      parentName: this.formatWords(
        retrieveOptions.templateOptions?.parentName || "{name}"
      ),
    }

    const summary =
      (!isClassOrInterface &&
        this.tryToFindInKnowledgeBase({
          str,
          templateOptions,
          knowledgeBase: isBoolean
            ? this.booleanSummaryKnowledgeBase
            : this.propertySummaryKnowledgeBase,
        })) ||
      this.tryToGetSummary({ str, kind, templateOptions })

    if (summary) {
      return summary
    }

    if (isClassOrInterface) {
      return `The associated ${this.formatWords(classOrInterfaceName || "")}.`
    }

    const words = this.formatWords(snakeToWords(str))

    return isBoolean
      ? `Whether the ${templateOptions.parentName} ${words}.`
      : `The ${words} of the ${templateOptions.parentName}.`
  }

  /**
   * Capitalize acronyms and expand abbreviations.
   *
   * @param str - The lowercase words to format.
   * @returns The formatted words.
   */
  private formatWords(str: string): string {
    return str
      .split(" ")
      .map((word) =>
        ACRONYMS.has(word) ? word.toUpperCase() : ABBREVIATIONS[word] || word
      )
      .join(" ")
  }
}

export default KnowledgeBaseFactory
