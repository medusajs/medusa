import * as fs from "fs"
import * as path from "path"
import type { TSESTree } from "@typescript-eslint/utils"
import { AST_NODE_TYPES } from "@typescript-eslint/utils"
import { parse } from "@typescript-eslint/typescript-estree"
import { FRAMEWORK_UTILS_SOURCE } from "../constants"
import { findProperty, getStringLiteralValue, unwrapTsExpression } from "./ast"

const MODEL_IMPORT = "model"
const DEFINE_METHOD = "define"
const DEFAULT_EXPORT = "default"
const EXTENSIONS = [".ts", ".js", ".mjs", ".cjs"]

type SourceFile = { path: string; ast: TSESTree.Program }

/**
 * Computes the name `model.define` gives a data model, e.g.
 * `blog.blog_post` → `BlogPost`. Mirrors `extractNameAndTableName` in
 * `packages/core/utils/src/dml/entity.ts` and must stay in sync with it.
 */
export const toDataModelName = (definedName: string): string => {
  const [schema, ...rest] = definedName.split(".")
  const name = rest.length ? rest.join(".") : schema
  const camelCased = /^([a-zA-Z][a-zA-Z0-9]*)(([A-Z][a-z0-9]+)+)$/.test(name)
    ? name
    : name
        .toLowerCase()
        .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase())

  return camelCased.charAt(0).toUpperCase() + camelCased.slice(1)
}

const getModuleExportName = (
  node: TSESTree.Identifier | TSESTree.StringLiteral
): string => {
  return node.type === AST_NODE_TYPES.Identifier ? node.name : node.value
}

const resolveRelativeImport = (
  source: string,
  fromFile: string
): string | null => {
  if (!source.startsWith(".")) {
    return null
  }
  const base = path.resolve(path.dirname(fromFile), source)
  const withoutJsExtension = base.replace(/\.[mc]?js$/, "")
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => `${withoutJsExtension}${ext}`),
    ...EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
  ]
  return (
    candidates.find((candidate) =>
      fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()
    ) ?? null
  )
}

const findVariableInit = (
  ast: TSESTree.Program,
  name: string
): TSESTree.Expression | null => {
  for (const statement of ast.body) {
    const declaration =
      statement.type === AST_NODE_TYPES.ExportNamedDeclaration
        ? statement.declaration
        : statement
    if (declaration?.type !== AST_NODE_TYPES.VariableDeclaration) {
      continue
    }
    for (const declarator of declaration.declarations) {
      if (
        declarator.id.type === AST_NODE_TYPES.Identifier &&
        declarator.id.name === name
      ) {
        return declarator.init
      }
    }
  }
  return null
}

const findImport = (
  ast: TSESTree.Program,
  localName: string
): { source: string; imported: string } | null => {
  for (const statement of ast.body) {
    if (statement.type !== AST_NODE_TYPES.ImportDeclaration) {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (specifier.local.name !== localName) {
        continue
      }
      if (specifier.type === AST_NODE_TYPES.ImportNamespaceSpecifier) {
        return null
      }
      return {
        source: statement.source.value,
        imported:
          specifier.type === AST_NODE_TYPES.ImportDefaultSpecifier
            ? DEFAULT_EXPORT
            : getModuleExportName(specifier.imported),
      }
    }
  }
  return null
}

const resolveString = (
  node: TSESTree.Node | undefined,
  ast: TSESTree.Program
): string | null => {
  if (node?.type === AST_NODE_TYPES.Identifier) {
    const init = findVariableInit(ast, node.name)
    return init && getStringLiteralValue(unwrapTsExpression(init))
  }
  return getStringLiteralValue(node)
}

/**
 * Creates a resolver that follows an expression in a linted file to the
 * `model.define` call behind it, through relative imports and re-exports, and
 * returns the data model's name.
 *
 * The resolver returns `null` when the model can't be determined statically,
 * such as for path aliases, packages, and computed names. Parsed files are
 * cached for the resolver's lifetime, so create one per linted file.
 */
export const createDataModelNameResolver = (
  filename: string,
  ast: TSESTree.Program
): ((expression: TSESTree.Expression) => string | null) => {
  const files = new Map<string, SourceFile | null>()

  const readImportedFile = (
    source: string,
    fromFile: string
  ): SourceFile | null => {
    const filePath = resolveRelativeImport(source, fromFile)
    if (!filePath) {
      return null
    }
    if (!files.has(filePath)) {
      let file: SourceFile | null
      try {
        file = {
          path: filePath,
          ast: parse(fs.readFileSync(filePath, "utf8")) as TSESTree.Program,
        }
      } catch {
        file = null
      }
      files.set(filePath, file)
    }
    return files.get(filePath) ?? null
  }

  const resolveDefineCall = (
    call: TSESTree.CallExpression,
    file: SourceFile
  ): string | null => {
    const nameOrConfig = call.arguments[0]
    const nameNode =
      nameOrConfig?.type === AST_NODE_TYPES.ObjectExpression
        ? (
            findProperty(nameOrConfig, "name") ??
            findProperty(nameOrConfig, "tableName")
          )?.value
        : nameOrConfig
    const definedName = resolveString(nameNode, file.ast)
    return definedName === null ? null : toDataModelName(definedName)
  }

  const resolveExpression = (
    node: TSESTree.Expression,
    file: SourceFile,
    visited: Set<string>
  ): string | null => {
    const expression = unwrapTsExpression(node)
    if (expression.type === AST_NODE_TYPES.Identifier) {
      return resolveBinding(expression.name, file, visited)
    }

    let current: TSESTree.Expression = expression
    while (
      current.type === AST_NODE_TYPES.CallExpression &&
      current.callee.type === AST_NODE_TYPES.MemberExpression
    ) {
      const { object, property } = current.callee
      if (object.type === AST_NODE_TYPES.Identifier) {
        const binding = findImport(file.ast, object.name)
        const isDefineCall =
          property.type === AST_NODE_TYPES.Identifier &&
          property.name === DEFINE_METHOD &&
          binding?.source === FRAMEWORK_UTILS_SOURCE &&
          binding.imported === MODEL_IMPORT
        return isDefineCall ? resolveDefineCall(current, file) : null
      }
      current = object
    }
    return null
  }

  const resolveBinding = (
    name: string,
    file: SourceFile,
    visited: Set<string>
  ): string | null => {
    const key = `${file.path}#local:${name}`
    if (visited.has(key)) {
      return null
    }
    visited.add(key)

    const init = findVariableInit(file.ast, name)
    if (init) {
      return resolveExpression(init, file, visited)
    }
    const binding = findImport(file.ast, name)
    const importedFile = binding && readImportedFile(binding.source, file.path)
    return importedFile
      ? resolveExport(binding.imported, importedFile, visited)
      : null
  }

  const resolveExport = (
    name: string,
    file: SourceFile,
    visited: Set<string>
  ): string | null => {
    const key = `${file.path}#export:${name}`
    if (visited.has(key)) {
      return null
    }
    visited.add(key)

    const wildcardSources: string[] = []

    for (const statement of file.ast.body) {
      if (statement.type === AST_NODE_TYPES.ExportDefaultDeclaration) {
        if (name === DEFAULT_EXPORT) {
          return resolveExpression(
            statement.declaration as TSESTree.Expression,
            file,
            visited
          )
        }
        continue
      }
      if (statement.type === AST_NODE_TYPES.ExportAllDeclaration) {
        if (!statement.exported) {
          wildcardSources.push(statement.source.value)
        }
        continue
      }
      if (statement.type !== AST_NODE_TYPES.ExportNamedDeclaration) {
        continue
      }
      for (const specifier of statement.specifiers) {
        if (getModuleExportName(specifier.exported) !== name) {
          continue
        }
        const local = getModuleExportName(specifier.local)
        if (!statement.source) {
          return resolveBinding(local, file, visited)
        }
        const source = readImportedFile(statement.source.value, file.path)
        return source ? resolveExport(local, source, visited) : null
      }
    }

    if (name === DEFAULT_EXPORT) {
      return null
    }

    const init = findVariableInit(file.ast, name)
    if (init) {
      return resolveExpression(init, file, visited)
    }

    for (const wildcardSource of wildcardSources) {
      const source = readImportedFile(wildcardSource, file.path)
      const resolved = source && resolveExport(name, source, visited)
      if (resolved) {
        return resolved
      }
    }
    return null
  }

  return (expression) =>
    resolveExpression(expression, { path: filename, ast }, new Set())
}
