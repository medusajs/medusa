import { readFileSync, statSync } from "fs"
import { createRequire } from "module"
import path from "path"
import type * as TypeScript from "typescript"

export type TS = typeof TypeScript
type Node = TypeScript.Node

/**
 * Loads a TypeScript compiler with a programmatic API, or `undefined` when
 * none is installed. TypeScript is a dev dependency of the project being
 * built, not of this package, so it may only be resolvable from the project.
 * TypeScript 7 has no such API: projects on it install
 * `@typescript/typescript6` next to it (as `medusa develop` needs too).
 */
export function loadTypeScript(): TS | undefined {
  const fromProject = createRequire(path.join(process.cwd(), "x.js"))
  for (const name of ["typescript", "@typescript/typescript6"]) {
    for (const load of [require, fromProject]) {
      try {
        const ts = load(name)
        if (typeof ts?.createSourceFile === "function") {
          return ts
        }
      } catch {
        // Not installed here: try the next place
      }
    }
  }
  return undefined
}

/** Something a name or expression was followed to */
export type Resolved = { node: Node; info: Described } | { module: string }

/** `lookupExport` found nothing exported under the name */
export const MISSING = Symbol("missing")
export type Lookup = Resolved | typeof MISSING | undefined

export type Literal = { known: true; value: unknown } | { known: false }

export type Kind = "function" | "other" | "unknown"

/**
 * What a compiled CommonJS file exports and declares, read from its syntax.
 */
export type Described = {
  file: string
  source?: TypeScript.SourceFile
  /** Why the file can't be described (set when nothing in it can be trusted) */
  failed?: string
  /**
   * Exported name -> the expression it is set to. `undefined` when the name
   * is exported but its value can't be followed.
   */
  exported: Map<string, Node | undefined>
  /** Top-level names -> declaration or initializer */
  locals: Map<string, Node>
  /** Destructured names -> what they are destructured from, and the property */
  imports: Map<string, { source: Node; prop: string }>
  /** What `__exportStar(<module>, exports)` calls re-export */
  stars: Node[]
  /** The uses of the exports object that were read into the fields above */
  understood: Set<Node>
}

const MAX_DEPTH = 10
const INTEROP_HELPERS = new Set([
  "__importStar",
  "__importDefault",
  "_interop_require_wildcard",
  "_interop_require_default",
])

/**
 * Describes compiled JavaScript files by parsing them, never loading them, and
 * follows names, re-exports and `require`s between files. Parsed files and
 * their descriptions are cached for the reader's lifetime.
 */
export class SourceReader {
  private described = new Map<string, Described>()
  private resolvedSpecs = new Map<string, string | undefined>()

  constructor(private ts: TS) {}

  readText(file: string): string | undefined {
    try {
      return readFileSync(file, "utf8")
    } catch {
      return undefined
    }
  }

  describe(file: string, text?: string): Described {
    const cached = this.described.get(file)
    if (cached) {
      return cached
    }

    const info: Described = {
      file,
      exported: new Map(),
      locals: new Map(),
      imports: new Map(),
      stars: [],
      understood: new Set(),
    }
    this.described.set(file, info)

    const content = text ?? this.readText(file)
    if (content === undefined) {
      info.failed = "can't be read"
      return info
    }

    try {
      const source = this.ts.createSourceFile(
        file,
        content,
        this.ts.ScriptTarget.ES2022,
        true,
        this.ts.ScriptKind.JS
      )
      info.source = source
      if ((source as any).parseDiagnostics?.length) {
        info.failed = "has a syntax error"
        return info
      }
      this.collect(info, source)
      if (!info.failed) {
        this.dropMutatedLocals(info, source)
      }
      if (!info.failed && this.setsExportsUnseen(info, source)) {
        info.failed = "sets its exports in a way that can't be read"
      }
    } catch {
      info.failed = "can't be parsed"
    }
    return info
  }

  /** Every call in the file, at any depth */
  callsOf(info: Described): TypeScript.CallExpression[] {
    const calls: TypeScript.CallExpression[] = []
    const visit = (node: Node) => {
      if (this.ts.isCallExpression(node)) {
        calls.push(node)
      }
      this.ts.forEachChild(node, visit)
    }
    if (info.source) {
      visit(info.source)
    }
    return calls
  }

  /**
   * Resolves a `require` specifier without loading anything: relative ones
   * against the file's folder, bare ones as Node would from there.
   */
  resolveSpec(spec: string, from: string): string | undefined {
    const dir = path.dirname(from)
    const key = `${dir}\0${spec}`
    if (this.resolvedSpecs.has(key)) {
      return this.resolvedSpecs.get(key)
    }

    let resolved: string | undefined
    if (spec.startsWith(".")) {
      const base = path.resolve(dir, spec)
      resolved = [
        base,
        `${base}.js`,
        `${base}.cjs`,
        path.join(base, "index.js"),
      ].find((candidate) =>
        statSync(candidate, { throwIfNoEntry: false })?.isFile()
      )
    } else {
      try {
        const found = require.resolve(spec, { paths: [dir] })
        resolved = path.isAbsolute(found) ? found : undefined
      } catch {
        resolved = undefined
      }
    }
    if (resolved && !/\.c?js$/.test(resolved)) {
      resolved = undefined
    }
    this.resolvedSpecs.set(key, resolved)
    return resolved
  }

  /**
   * What `name` is exported as from a file, following re-exports. `MISSING`
   * when the file (and everything it re-exports) has no such export,
   * `undefined` when that can't be told.
   */
  lookupExport(
    file: string,
    name: string,
    depth = 0,
    visited = new Set<string>()
  ): Lookup {
    const key = `${file}\0${name}`
    if (depth > MAX_DEPTH) {
      return undefined
    }
    if (visited.has(key)) {
      return MISSING
    }
    visited.add(key)

    const info = this.describe(file)
    if (info.failed) {
      return undefined
    }
    if (info.exported.has(name)) {
      return this.resolve(info.exported.get(name), info, depth + 1)
    }
    // A star re-export never carries `default`
    if (name === "default") {
      return MISSING
    }

    let complete = true
    for (const star of info.stars) {
      const target = this.resolve(star, info, depth + 1)
      const found =
        target && "module" in target
          ? this.lookupExport(target.module, name, depth + 1, visited)
          : undefined
      if (found === undefined) {
        complete = false
      } else if (found !== MISSING) {
        return found
      }
    }
    return complete ? MISSING : undefined
  }

  /**
   * Follows an expression to what it is declared as: through local names,
   * `exports.X`, imports from other files and one or more property accesses on
   * object literals. `undefined` when it can't be followed.
   */
  resolve(
    node: Node | undefined,
    info: Described,
    depth = 0
  ): Resolved | undefined {
    const ts = this.ts
    node = this.unwrap(node)
    if (!node || depth > MAX_DEPTH) {
      return undefined
    }

    if (ts.isIdentifier(node)) {
      const imported = info.imports.get(node.text)
      if (imported) {
        // `const { a: b } = x` makes `b` what `x.a` is
        const base = this.resolve(imported.source, info, depth + 1)
        return this.property(base, imported.prop, depth)
      }
      if (info.locals.has(node.text)) {
        return this.resolve(info.locals.get(node.text), info, depth + 1)
      }
      return { node, info }
    }

    if (ts.isCallExpression(node)) {
      if (this.isRequire(node)) {
        const file = this.resolveSpec(this.requireArgument(node)!, info.file)
        return file ? { module: file } : undefined
      }
      if (this.isInteropHelper(node) && node.arguments.length >= 1) {
        return this.resolve(node.arguments[0], info, depth + 1)
      }
      return { node, info }
    }

    const member = this.memberOf(node)
    if (member) {
      if (this.isExportsObject(member.object)) {
        return info.exported.has(member.name)
          ? this.resolve(info.exported.get(member.name), info, depth + 1)
          : { node, info }
      }
      const base = this.resolve(member.object, info, depth + 1)
      const followable =
        base && ("module" in base || ts.isObjectLiteralExpression(base.node))
      return followable
        ? this.property(base, member.name, depth)
        : { node, info }
    }

    return { node, info }
  }

  /** The property of a module (an export) or of an object literal */
  private property(
    base: Resolved | undefined,
    name: string,
    depth: number
  ): Resolved | undefined {
    if (base && "module" in base) {
      const found = this.lookupExport(base.module, name, depth + 1)
      return found === MISSING ? undefined : found
    }
    if (base && this.ts.isObjectLiteralExpression(base.node)) {
      const value = this.objectProperty(base.node, name)
      return value ? this.resolve(value, base.info, depth + 1) : undefined
    }
    return undefined
  }

  /** Whether a value is a function (a class is one too), provably not, or unknown */
  kindOf(resolved: Resolved | undefined): Kind {
    const ts = this.ts
    if (!resolved || "module" in resolved) {
      return "unknown"
    }
    const node = resolved.node
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isClassDeclaration(node) ||
      ts.isClassExpression(node)
    ) {
      return "function"
    }
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateExpression(node) ||
      ts.isNumericLiteral(node) ||
      ts.isRegularExpressionLiteral(node) ||
      ts.isObjectLiteralExpression(node) ||
      ts.isArrayLiteralExpression(node) ||
      ts.isVoidExpression(node) ||
      node.kind === ts.SyntaxKind.TrueKeyword ||
      node.kind === ts.SyntaxKind.FalseKeyword ||
      node.kind === ts.SyntaxKind.NullKeyword ||
      (ts.isIdentifier(node) && node.text === "undefined")
    ) {
      return "other"
    }
    if (ts.isPrefixUnaryExpression(node)) {
      return this.kindOf(this.resolve(node.operand, resolved.info)) === "other"
        ? "other"
        : "unknown"
    }
    return "unknown"
  }

  /**
   * The value of an expression written out in the source: strings, numbers,
   * booleans, null, and arrays and objects of them, following names.
   */
  literal(resolved: Resolved | undefined, depth = 0): Literal {
    const ts = this.ts
    if (!resolved || "module" in resolved || depth > 20) {
      return { known: false }
    }
    const { node, info } = resolved

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      return { known: true, value: node.text }
    }
    if (ts.isNumericLiteral(node)) {
      return { known: true, value: Number(node.text) }
    }
    if (node.kind === ts.SyntaxKind.TrueKeyword) {
      return { known: true, value: true }
    }
    if (node.kind === ts.SyntaxKind.FalseKeyword) {
      return { known: true, value: false }
    }
    if (node.kind === ts.SyntaxKind.NullKeyword) {
      return { known: true, value: null }
    }
    if (ts.isPrefixUnaryExpression(node)) {
      const inner = this.literal(this.resolve(node.operand, info), depth + 1)
      if (!inner.known) {
        return inner
      }
      if (node.operator === ts.SyntaxKind.ExclamationToken) {
        return { known: true, value: !inner.value }
      }
      if (
        node.operator === ts.SyntaxKind.MinusToken &&
        typeof inner.value === "number"
      ) {
        return { known: true, value: -inner.value }
      }
      return { known: false }
    }
    if (ts.isObjectLiteralExpression(node)) {
      const value: Record<string, unknown> = {}
      for (const prop of node.properties) {
        const name = this.propertyName(prop)
        if (name === undefined || name === "__proto__") {
          return { known: false }
        }
        let initializer: Node
        if (ts.isPropertyAssignment(prop)) {
          initializer = prop.initializer
        } else if (ts.isShorthandPropertyAssignment(prop)) {
          initializer = prop.name
        } else {
          return { known: false }
        }
        const inner = this.literal(this.resolve(initializer, info), depth + 1)
        if (!inner.known) {
          return inner
        }
        value[name] = inner.value
      }
      return { known: true, value }
    }
    if (ts.isArrayLiteralExpression(node)) {
      const value: unknown[] = []
      for (const element of node.elements) {
        if (ts.isSpreadElement(element) || ts.isOmittedExpression(element)) {
          return { known: false }
        }
        const inner = this.literal(this.resolve(element, info), depth + 1)
        if (!inner.known) {
          return inner
        }
        value.push(inner.value)
      }
      return { known: true, value }
    }
    return { known: false }
  }

  /**
   * What `function.name` is at run time for a function node, when it can be
   * told: its own name, or the variable it is assigned to.
   */
  functionName(node: Node): string | undefined {
    const ts = this.ts
    if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) {
      return node.name?.text
    }
    if (ts.isFunctionExpression(node) && node.name) {
      return node.name.text
    }
    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) {
      let parent: Node | undefined = node.parent
      while (parent && ts.isParenthesizedExpression(parent)) {
        parent = parent.parent
      }
      if (
        parent &&
        ts.isVariableDeclaration(parent) &&
        ts.isIdentifier(parent.name)
      ) {
        return parent.name.text
      }
    }
    return undefined
  }

  /**
   * The exported name of the workflow a `<target>.hooks.<name>(...)` call is
   * on, following one level of local alias and renamed imports.
   */
  workflowNameOf(
    target: Node | undefined,
    info: Described,
    depth = 0
  ): string | undefined {
    const ts = this.ts
    const node = this.unwrap(target)
    if (!node || depth > 5) {
      return undefined
    }
    if (ts.isPropertyAccessExpression(node)) {
      return node.name.text
    }
    if (ts.isIdentifier(node)) {
      const imported = info.imports.get(node.text)
      if (imported) {
        return imported.prop
      }
      const local = this.unwrap(info.locals.get(node.text))
      if (
        local &&
        (ts.isIdentifier(local) || ts.isPropertyAccessExpression(local))
      ) {
        return this.workflowNameOf(local, info, depth + 1)
      }
      return node.text
    }
    return undefined
  }

  /** `foo` for `foo(...)` and `x.foo(...)`, also through `(0, x.foo)(...)` */
  calleeName(call: TypeScript.CallExpression): string | undefined {
    const ts = this.ts
    const callee = this.unwrap(call.expression)
    if (callee && ts.isIdentifier(callee)) {
      return callee.text
    }
    if (callee && ts.isPropertyAccessExpression(callee)) {
      // swc helpers are called as `_helper._(...)`
      const object = this.unwrap(callee.expression)
      return callee.name.text === "_" && object && ts.isIdentifier(object)
        ? object.text
        : callee.name.text
    }
    return undefined
  }

  /** The property named `name` of an object literal, `undefined` when it has none */
  objectProperty(
    object: TypeScript.ObjectLiteralExpression,
    name: string
  ): Node | undefined {
    const ts = this.ts
    for (const prop of object.properties) {
      if (this.propertyName(prop) !== name) {
        continue
      }
      if (ts.isPropertyAssignment(prop)) {
        return prop.initializer
      }
      if (ts.isShorthandPropertyAssignment(prop)) {
        return prop.name
      }
    }
    return undefined
  }

  propertyName(node: Node): string | undefined {
    const ts = this.ts
    const name = (node as { name?: Node }).name
    if (
      name &&
      (ts.isIdentifier(name) ||
        ts.isStringLiteral(name) ||
        ts.isNumericLiteral(name) ||
        ts.isNoSubstitutionTemplateLiteral(name))
    ) {
      return name.text
    }
    return undefined
  }

  /** Strips parentheses and comma sequences: `(0, a.b)` is `a.b` */
  unwrap(node: Node | undefined): Node | undefined {
    const ts = this.ts
    while (node) {
      if (ts.isParenthesizedExpression(node)) {
        node = node.expression
      } else if (ts.isNonNullExpression(node)) {
        node = node.expression
      } else if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.CommaToken
      ) {
        node = node.right
      } else {
        break
      }
    }
    return node
  }

  private isExportsObject(node: Node | undefined): boolean {
    const ts = this.ts
    node = this.unwrap(node)
    if (!node) {
      return false
    }
    return (
      (ts.isIdentifier(node) && node.text === "exports") ||
      this.isModuleExports(node)
    )
  }

  private isModuleExports(node: Node): boolean {
    const ts = this.ts
    return (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "module" &&
      node.name.text === "exports"
    )
  }

  private memberOf(node: Node): { object: Node; name: string } | undefined {
    const ts = this.ts
    if (ts.isPropertyAccessExpression(node)) {
      return { object: node.expression, name: node.name.text }
    }
    if (
      ts.isElementAccessExpression(node) &&
      (ts.isStringLiteral(node.argumentExpression) ||
        ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
    ) {
      return { object: node.expression, name: node.argumentExpression.text }
    }
    return undefined
  }

  private requireArgument(call: TypeScript.CallExpression): string | undefined {
    const ts = this.ts
    const [argument] = call.arguments
    return call.arguments.length === 1 &&
      argument &&
      (ts.isStringLiteral(argument) ||
        ts.isNoSubstitutionTemplateLiteral(argument))
      ? argument.text
      : undefined
  }

  private isRequire(call: TypeScript.CallExpression): boolean {
    const callee = this.unwrap(call.expression)
    return (
      !!callee &&
      this.ts.isIdentifier(callee) &&
      callee.text === "require" &&
      this.requireArgument(call) !== undefined
    )
  }

  private isInteropHelper(call: TypeScript.CallExpression): boolean {
    const name = this.calleeName(call)
    return !!name && INTEROP_HELPERS.has(name)
  }

  private returnedExpression(prop: Node): Node | undefined {
    const ts = this.ts
    let fn: Node | undefined
    if (ts.isPropertyAssignment(prop)) {
      fn = this.unwrap(prop.initializer)
    } else if (ts.isMethodDeclaration(prop)) {
      fn = prop
    }
    if (!fn) {
      return undefined
    }
    if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) {
      return fn.body
    }
    if (
      (ts.isFunctionExpression(fn) ||
        ts.isArrowFunction(fn) ||
        ts.isMethodDeclaration(fn)) &&
      fn.body &&
      ts.isBlock(fn.body) &&
      fn.body.statements.length === 1 &&
      ts.isReturnStatement(fn.body.statements[0])
    ) {
      return fn.body.statements[0].expression
    }
    return undefined
  }

  private hasExportModifier(statement: Node): boolean {
    const ts = this.ts
    return (
      ts.canHaveModifiers(statement) &&
      !!ts
        .getModifiers(statement)
        ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    )
  }

  /**
   * Drops local bindings that are reassigned or mutated outside their
   * initializer (including inside top-level `if`/`try` blocks), so exports
   * referencing them are treated as unknown instead of using the initial value.
   */
  private dropMutatedLocals(info: Described, source: TypeScript.SourceFile) {
    const ts = this.ts
    const rootIdentifier = (node: Node): string | undefined => {
      let current = this.unwrap(node)
      while (
        current &&
        (ts.isPropertyAccessExpression(current) ||
          ts.isElementAccessExpression(current))
      ) {
        current = this.unwrap(current.expression)
      }
      return current && ts.isIdentifier(current) ? current.text : undefined
    }
    const drop = (name: string | undefined) => {
      if (name) {
        info.locals.delete(name)
        info.imports.delete(name)
      }
    }
    const visit = (node: Node) => {
      if (ts.isFunctionLike(node) || ts.isClassLike(node)) {
        return
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      ) {
        drop(rootIdentifier(node.left))
      } else if (
        ts.isPostfixUnaryExpression(node) ||
        (ts.isPrefixUnaryExpression(node) &&
          (node.operator === ts.SyntaxKind.PlusPlusToken ||
            node.operator === ts.SyntaxKind.MinusMinusToken))
      ) {
        drop(rootIdentifier(node.operand))
      } else if (ts.isDeleteExpression(node)) {
        drop(rootIdentifier(node.expression))
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.parent.parent.parent !== source
      ) {
        drop(node.name.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }

  /**
   * Whether top-level code uses the exports object in a way `collect` didn't
   * read (`Object.assign(exports, ...)`, `exports[name] = ...`, an assignment
   * inside an `if`): the file may then export more than was found. Reading
   * `exports.X` is fine. Functions aren't entered: what they do when called
   * isn't known either way, and the compilers' own helpers are functions.
   */
  private setsExportsUnseen(info: Described, source: Node): boolean {
    const ts = this.ts
    const isWritten = (node: Node) => {
      const parent = node.parent
      return (
        (ts.isBinaryExpression(parent) &&
          parent.left === node &&
          parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
        ts.isDeleteExpression(parent) ||
        ts.isPrefixUnaryExpression(parent) ||
        ts.isPostfixUnaryExpression(parent)
      )
    }
    const visit = (node: Node): boolean => {
      if (ts.isFunctionLike(node) || ts.isClassLike(node)) {
        return false
      }
      const parent = node.parent
      const isExports =
        this.isModuleExports(node) ||
        (ts.isIdentifier(node) &&
          node.text === "exports" &&
          !(
            (ts.isPropertyAccessExpression(parent) ||
              ts.isPropertyAssignment(parent)) &&
            parent.name === node
          ))
      if (isExports) {
        if (info.understood.has(node)) {
          return false
        }
        const member = this.memberOf(parent)
        return !(member && member.object === node && !isWritten(parent))
      }
      return !!ts.forEachChild(node, (child) => visit(child) || undefined)
    }
    return visit(source)
  }

  private collect(info: Described, source: TypeScript.SourceFile) {
    const ts = this.ts
    for (const statement of source.statements) {
      if (
        ts.isImportDeclaration(statement) ||
        ts.isImportEqualsDeclaration(statement) ||
        ts.isExportDeclaration(statement) ||
        ts.isExportAssignment(statement) ||
        this.hasExportModifier(statement)
      ) {
        info.failed = "uses ES module syntax"
        return
      }

      if (
        ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement)
      ) {
        if (statement.name) {
          info.locals.set(statement.name.text, statement)
        }
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (!declaration.initializer) {
            continue
          }
          if (ts.isIdentifier(declaration.name)) {
            info.locals.set(declaration.name.text, declaration.initializer)
          } else if (ts.isObjectBindingPattern(declaration.name)) {
            // const { a, b: c } = require("x")
            const source = declaration.initializer
            for (const element of declaration.name.elements) {
              if (element.dotDotDotToken || !ts.isIdentifier(element.name)) {
                continue
              }
              const property = element.propertyName
              const prop = property
                ? ts.isIdentifier(property) || ts.isStringLiteral(property)
                  ? property.text
                  : undefined
                : element.name.text
              if (prop !== undefined) {
                info.imports.set(element.name.text, { source, prop })
              }
            }
          }
        }
      } else if (ts.isExpressionStatement(statement)) {
        this.collectExpression(info, statement.expression)
      }
    }
  }

  private collectExpression(info: Described, expression: Node) {
    const ts = this.ts
    if (ts.isParenthesizedExpression(expression)) {
      return this.collectExpression(info, expression.expression)
    }
    if (ts.isBinaryExpression(expression)) {
      if (expression.operatorToken.kind === ts.SyntaxKind.CommaToken) {
        this.collectExpression(info, expression.left)
        this.collectExpression(info, expression.right)
      } else if (expression.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        this.collectAssignment(info, expression)
      }
      return
    }
    if (ts.isCallExpression(expression)) {
      this.collectCall(info, expression)
    }
  }

  /** `exports.a = exports.b = value`; `exports.a = void 0` only declares */
  private collectAssignment(
    info: Described,
    expression: TypeScript.BinaryExpression
  ) {
    const ts = this.ts
    const targets: Node[] = []
    let current: Node | undefined = expression
    while (
      current &&
      ts.isBinaryExpression(current) &&
      current.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      targets.push(current.left)
      current = this.unwrap(current.right)
    }
    const declares = !current || ts.isVoidExpression(current)
    for (const target of targets) {
      if (this.isModuleExports(target)) {
        info.failed = "assigns module.exports"
        return
      }
      const member = this.memberOf(target)
      if (member && this.isExportsObject(member.object)) {
        info.understood.add(this.unwrap(member.object)!)
        if (!declares) {
          info.exported.set(member.name, current)
        }
      }
    }
  }

  private collectCall(info: Described, call: TypeScript.CallExpression) {
    const ts = this.ts
    const callee = this.unwrap(call.expression)
    const args = call.arguments

    // Object.defineProperty(exports, "X", { get: function () { return Y } })
    if (
      callee &&
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === "defineProperty" &&
      args.length === 3 &&
      this.isExportsObject(args[0]) &&
      ts.isStringLiteral(args[1]) &&
      ts.isObjectLiteralExpression(args[2])
    ) {
      info.understood.add(this.unwrap(args[0])!)
      for (const prop of args[2].properties) {
        const name = this.propertyName(prop)
        if (name === "get") {
          info.exported.set(args[1].text, this.returnedExpression(prop))
        } else if (name === "value" && ts.isPropertyAssignment(prop)) {
          info.exported.set(args[1].text, prop.initializer)
        }
      }
      return
    }

    const name = this.calleeName(call)
    // swc: _export(exports, { X: function () { return Y } })
    if (
      name === "_export" &&
      args.length === 2 &&
      this.isExportsObject(args[0]) &&
      ts.isObjectLiteralExpression(args[1])
    ) {
      info.understood.add(this.unwrap(args[0])!)
      for (const prop of args[1].properties) {
        const exportName = this.propertyName(prop)
        if (exportName !== undefined) {
          info.exported.set(exportName, this.returnedExpression(prop))
        }
      }
      return
    }

    // __exportStar(require("./x"), exports), _export_star(require("./x"), exports)
    if (
      (name === "__exportStar" || name === "_export_star") &&
      args.length >= 2 &&
      this.isExportsObject(args[1])
    ) {
      info.understood.add(this.unwrap(args[1])!)
      info.stars.push(args[0])
    }
  }
}
