import { type BuildManifest, isObject } from "@medusajs/framework/utils"

export type MiddlewareManifestEntry = NonNullable<
  BuildManifest["middlewares"]
>[string]

/**
 * Whether a value survives a JSON round trip unchanged.
 */
export const isPlainData = (value: unknown) => {
  try {
    const json = JSON.stringify(value)
    return json !== undefined && JSON.stringify(JSON.parse(json)) === json
  } catch {
    return false
  }
}

/**
 * What the build manifest records about a `middlewares` file, or why the file
 * keeps loading at boot.
 *
 * Settings that can't be serialized (an `additionalDataValidator`, an `audit`
 * object, the `errorHandler`) are recorded by presence only: the framework
 * reads them from the file on first use.
 */
export function describeMiddlewareFile(
  config: any
): { entry: MiddlewareManifestEntry } | { kept: string } {
  if (!config) {
    return { kept: "middlewares: no default export" }
  }

  const namespaces = config.audit?.namespaces
  if (
    namespaces !== undefined &&
    !(
      Array.isArray(namespaces) &&
      namespaces.every((namespace) => typeof namespace === "string")
    )
  ) {
    // The loader rejects these: keep the error at boot
    return { kept: "middlewares: audit.namespaces isn't a list of paths" }
  }

  const routes: MiddlewareManifestEntry["routes"] = []
  for (const route of config.routes ?? []) {
    if (
      (route.policies !== undefined && !isPlainData(route.policies)) ||
      (route.bodyParser !== undefined && !isPlainData(route.bodyParser))
    ) {
      return { kept: "middlewares: route config isn't plain data" }
    }

    routes.push({
      matcher:
        route.matcher instanceof RegExp
          ? { regexp: route.matcher.source, flags: route.matcher.flags }
          : String(route.matcher),
      ...(route.methods !== undefined && { methods: route.methods }),
      ...(route.policies !== undefined && { policies: route.policies }),
      ...(route.bodyParser !== undefined && { bodyParser: route.bodyParser }),
      middlewareArity: (route.middlewares ?? []).map(
        (fn: Function) => fn.length
      ),
      ...(route.additionalDataValidator !== undefined && {
        additionalDataValidator: true,
      }),
      ...(route.audit !== undefined && {
        audit:
          typeof route.audit === "boolean"
            ? route.audit
            : isObject(route.audit)
              ? ("deferred" as const)
              : !!route.audit,
      }),
    })
  }

  return {
    entry: {
      ...(config.errorHandler && { errorHandler: true }),
      ...(namespaces !== undefined && { auditNamespaces: namespaces }),
      routes,
    },
  }
}
