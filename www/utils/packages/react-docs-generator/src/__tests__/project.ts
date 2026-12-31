import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import path from "path"
import { fileURLToPath } from "url"
import { afterAll } from "vitest"

export type Project = {
  root: string
  src: string
  output: string
  tsconfigPath: string
  resolve: (filePath: string) => string
  write: (filePath: string, content: string) => string
  read: (filePath: string) => string
  exists: (filePath: string) => boolean
}

const REACT_TYPES = `
export = React
export as namespace React

declare namespace React {
  interface ReactElement { type: unknown }
  type ReactNode = ReactElement | string | number | boolean | null | undefined
  interface FunctionComponent<P = {}> {
    (props: P): ReactNode | Promise<ReactNode>
    displayName?: string
  }
  interface ForwardRefExoticComponent<P> {
    (props: P): ReactNode
    displayName?: string
  }
  interface HTMLAttributes<T> {
    /** The CSS classes. */
    className?: string
    id?: string
    onClick?: (event: T) => void
  }
  type ComponentPropsWithoutRef<T> =
    T extends (props: infer P) => any ? { [K in keyof P]: P[K] } : {}
  function forwardRef<T, P = {}>(
    render: (props: P, ref: T) => ReactNode
  ): ForwardRefExoticComponent<P>
  class Component<P> {
    constructor(props: P)
    props: P
    render(): ReactNode
  }
  namespace JSX {
    interface Element extends ReactElement {}
    interface IntrinsicElements { [name: string]: any }
  }
}
`

const PRIMITIVES_TYPES = `
import * as React from "react"

declare const Orientation: {
  readonly HORIZONTAL: "horizontal"
  readonly VERTICAL: "vertical"
}
type Orientation = (typeof Orientation)[keyof typeof Orientation]

export interface RootProps {
  /** Whether it's open. */
  open?: boolean
  /** The orientation. */
  orientation?: Orientation
  modal?: boolean
}
export declare const Root: React.FunctionComponent<RootProps>
export declare const version: { value: string }
`

const FIRST_COMPONENT = `
import * as Primitives from "primitives"

export const First = Primitives.Root
`

const TSDOC_CONFIG_PATH = fileURLToPath(
  new URL("../../../typedoc-config/tsdoc.json", import.meta.url)
)

const roots: string[] = []

afterAll(() => {
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true }))
})

/**
 * Create a temporary project of React components, with minimal types of React
 * and of an external `primitives` library. It's removed after the test file runs.
 */
export function createProject(files: Record<string, string> = {}): Project {
  const root = realpathSync(
    mkdtempSync(path.join(tmpdir(), "react-docs-generator-"))
  )
  roots.push(root)

  const resolve = (filePath: string) => path.join(root, filePath)
  const project: Project = {
    root,
    src: resolve("src"),
    output: resolve("output"),
    tsconfigPath: resolve("tsconfig.json"),
    resolve,
    write: (filePath, content) => {
      mkdirSync(path.dirname(resolve(filePath)), { recursive: true })
      writeFileSync(resolve(filePath), content)
      return resolve(filePath)
    },
    read: (filePath) => readFileSync(resolve(filePath), "utf-8"),
    exists: (filePath) => existsSync(resolve(filePath)),
  }

  const defaultFiles: Record<string, string> = {
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2021",
        lib: ["ES2021"],
        module: "ESNext",
        moduleResolution: "Bundler",
        jsx: "react",
        types: [],
        noEmit: true,
      },
      include: ["src"],
    }),
    "tsdoc.json": JSON.stringify({ extends: [TSDOC_CONFIG_PATH] }),
    // Typedoc doesn't resolve the props of the entry point's first component, so
    // tests export this one before the components they check.
    "src/first.tsx": FIRST_COMPONENT,
    "node_modules/@types/react/package.json": JSON.stringify({
      name: "@types/react",
      version: "19.0.0",
      types: "index.d.ts",
    }),
    "node_modules/@types/react/index.d.ts": REACT_TYPES,
    "node_modules/primitives/package.json": JSON.stringify({
      name: "primitives",
      version: "1.0.0",
      types: "index.d.ts",
    }),
    "node_modules/primitives/index.d.ts": PRIMITIVES_TYPES,
  }

  Object.entries({ ...defaultFiles, ...files }).forEach(([file, content]) =>
    project.write(file, content)
  )

  return project
}
