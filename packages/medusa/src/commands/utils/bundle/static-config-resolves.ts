/**
 * The module specifiers a configuration file names with a string literal
 * `resolve`, found in its source without evaluating it.
 *
 * A configuration can enable a provider only when an environment variable is
 * set (`...(process.env.STRIPE_API_KEY ? [{ resolve: "..." }] : [])`). The
 * build may not have that variable, so the evaluated configuration lacks the
 * provider the running app will load.
 *
 * Matches `resolve: "x"`, `resolve: 'x'`, `"resolve": "x"` and a template
 * literal without `${}`. Values that aren't a literal (`resolve: someVar`) and
 * relative or absolute paths (the application is bundled whole) are ignored.
 */
const LITERAL_RESOLVE =
  /(?<![\w$.])(?:resolve|"resolve"|'resolve'|`resolve`)\s*:\s*(?:"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\$]|\\.|\$(?!\{))*)`)\s*(?=[,}\])]|$)/gm

export function findLiteralResolves(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(LITERAL_RESOLVE)) {
    const value = match[1] ?? match[2] ?? match[3]
    if (!value || value.includes("\\")) {
      continue
    }
    if (value.startsWith(".") || value.startsWith("/")) {
      continue
    }
    found.add(value)
  }
  return [...found]
}
