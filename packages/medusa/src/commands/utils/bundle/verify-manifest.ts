/**
 * What discovery records about resources, in the shape of the build manifest.
 */
export type DiscoveredResources = {
  routes?: Record<string, unknown>
  subscribers?: Record<string, unknown>
  /** Workflow id -> the file defining it */
  workflows?: Record<string, string>
  /** Workflow id -> files registering hooks on it */
  workflowHooks?: Record<string, string[]>
  lazyWorkflowFiles?: string[]
}

export type ManifestVerification = {
  /** Both recorded it and the values differ */
  different: string[]
  /** Loading recorded it, reading didn't, and no unreadable file explains it */
  onlyByLoading: string[]
  /** Reading recorded it, loading didn't */
  onlyByReading: string[]
  /** Entries only loading recorded that an unreadable file explains */
  expected: number
}

const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortKeys)
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])])
    )
  }
  return value
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))

/**
 * Compares what reading the files found with what loading them found.
 * Middlewares are not compared: reading never describes them, they load at
 * boot.
 *
 * @param explained - Files that load at boot (the reader's unreadable files
 * and the ones kept eager): loading finds more in them, as expected.
 */
export function compareDiscoveries({
  reading,
  loading,
  explained,
}: {
  reading: DiscoveredResources
  loading: DiscoveredResources
  explained: Record<string, string>
}): ManifestVerification {
  const out: ManifestVerification = {
    different: [],
    onlyByLoading: [],
    onlyByReading: [],
    expected: 0,
  }
  const isExplained = (file: string) => file in explained
  const loadingOnly = (file: string, message: string) => {
    if (isExplained(file)) {
      out.expected++
    } else {
      out.onlyByLoading.push(message)
    }
  }

  // Resources keyed by their file: routes and subscribers
  for (const kind of ["routes", "subscribers"] as const) {
    const read = reading[kind] ?? {}
    const loaded = loading[kind] ?? {}
    for (const file of Object.keys(loaded)) {
      if (!(file in read)) {
        loadingOnly(file, `${kind}: ${file}`)
      } else if (
        !same(normalise(kind, read[file]), normalise(kind, loaded[file]))
      ) {
        out.different.push(
          `${kind}: ${file}: reading ${JSON.stringify(read[file])}, loading ${JSON.stringify(loaded[file])}`
        )
      }
    }
    for (const file of Object.keys(read)) {
      if (!(file in loaded)) {
        out.onlyByReading.push(`${kind}: ${file}`)
      }
    }
  }

  // Workflow id -> defining file
  const readWorkflows = reading.workflows ?? {}
  const loadedWorkflows = loading.workflows ?? {}
  for (const [id, file] of Object.entries(loadedWorkflows)) {
    if (!(id in readWorkflows)) {
      loadingOnly(file, `workflows: ${id} (${file})`)
    } else if (readWorkflows[id] !== file) {
      out.different.push(
        `workflows: ${id}: reading ${readWorkflows[id]}, loading ${file}`
      )
    }
  }
  for (const [id, file] of Object.entries(readWorkflows)) {
    if (!(id in loadedWorkflows)) {
      out.onlyByReading.push(`workflows: ${id} (${file})`)
    }
  }

  // Workflow id -> files registering hooks
  const readHooks = reading.workflowHooks ?? {}
  const loadedHooks = loading.workflowHooks ?? {}
  for (const id of new Set([
    ...Object.keys(readHooks),
    ...Object.keys(loadedHooks),
  ])) {
    const read = new Set(readHooks[id] ?? [])
    const loaded = new Set(loadedHooks[id] ?? [])
    const missingFromReading = [...loaded].filter((file) => !read.has(file))
    const unexplained = missingFromReading.filter((file) => !isExplained(file))
    out.expected += missingFromReading.length - unexplained.length
    const onlyRead = [...read].filter((file) => !loaded.has(file))

    if (unexplained.length && onlyRead.length) {
      out.different.push(
        `workflowHooks: ${id}: reading ${[...read].sort().join(", ")}, loading ${[...loaded].sort().join(", ")}`
      )
    } else {
      out.onlyByLoading.push(
        ...unexplained.map((file) => `workflowHooks: ${id} (${file})`)
      )
      out.onlyByReading.push(
        ...onlyRead.map((file) => `workflowHooks: ${id} (${file})`)
      )
    }
  }

  // Files loaded on first use
  const readLazy = new Set(reading.lazyWorkflowFiles ?? [])
  const loadedLazy = new Set(loading.lazyWorkflowFiles ?? [])
  for (const file of loadedLazy) {
    if (!readLazy.has(file)) {
      loadingOnly(file, `lazyWorkflowFiles: ${file}`)
    }
  }
  for (const file of readLazy) {
    if (!loadedLazy.has(file)) {
      out.onlyByReading.push(`lazyWorkflowFiles: ${file}`)
    }
  }

  return out
}

/** Routes list their methods in export order: compare them sorted */
function normalise(kind: "routes" | "subscribers", value: unknown) {
  if (kind === "routes" && value && typeof value === "object") {
    const route = value as { methods?: string[] }
    return { ...route, methods: [...(route.methods ?? [])].sort() }
  }
  return value
}
