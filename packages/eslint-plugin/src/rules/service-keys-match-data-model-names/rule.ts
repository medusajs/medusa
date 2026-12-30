import type { TSESTree } from "@typescript-eslint/utils"
import { AST_NODE_TYPES } from "@typescript-eslint/utils"
import { createRule } from "../../create-rule"
import { getPropertyKeyName, resolveObjectExpression } from "../../util/ast"
import { createDataModelNameResolver } from "../../util/data-model"
import {
  createMedusaServiceBindings,
  trackMedusaServiceImports,
} from "../../util/service-scope"

type MessageIds = "keyMismatch"

const isPluralOf = (plural: string, singular: string): boolean =>
  plural === `${singular}s` ||
  plural === `${singular}es` ||
  plural === singular.replace(/y$/, "ies")

// Query and `MedusaService` both pluralize the names in their methods, so
// `Posts` and `Post` generate the same method.
const generatesSameMethods = (key: string, modelName: string): boolean => {
  const name = key.charAt(0).toUpperCase() + key.slice(1)
  return (
    name === modelName ||
    isPluralOf(name, modelName) ||
    isPluralOf(modelName, name)
  )
}

export const rule = createRule<[], MessageIds>({
  name: "service-keys-match-data-model-names",
  meta: {
    type: "problem",
    docs: {
      description:
        "Keys passed to `MedusaService({ ... })` must match the names their data models are defined with in `model.define(name, ...)`.",
    },
    messages: {
      keyMismatch:
        "`MedusaService` key `{{key}}` doesn't match its data model's name `{{modelName}}`. Query looks for service methods named after the data model, but `MedusaService` names them after the key, so retrieving `{{modelName}}` with Query fails at runtime. Rename the key to `{{modelName}}`, or change the name passed to `model.define`.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    if (context.filename.startsWith("<")) {
      return {}
    }

    const bindings = createMedusaServiceBindings()
    const resolveModelName = createDataModelNameResolver(
      context.filename,
      context.sourceCode.ast
    )

    return {
      ImportDeclaration(node) {
        trackMedusaServiceImports(node, bindings)
      },

      CallExpression(node) {
        if (
          node.callee.type !== AST_NODE_TYPES.Identifier ||
          !bindings.medusaService.has(node.callee.name)
        ) {
          return
        }
        const models = resolveObjectExpression(
          node.arguments[0],
          context.sourceCode.getScope(node)
        )

        for (const property of models?.properties ?? []) {
          const key = getPropertyKeyName(property)
          if (!key || property.type !== AST_NODE_TYPES.Property) {
            continue
          }
          const modelName = resolveModelName(
            property.value as TSESTree.Expression
          )
          if (!modelName || generatesSameMethods(key, modelName)) {
            continue
          }
          context.report({
            node: property.key,
            messageId: "keyMismatch",
            data: { key, modelName },
          })
        }
      },
    }
  },
})

export default rule
