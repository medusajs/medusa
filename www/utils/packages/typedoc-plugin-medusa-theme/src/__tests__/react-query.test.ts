import { DeclarationReflection, SignatureReflection } from "typedoc"
import { describe, expect, it } from "vitest"
import {
  cleanUpParameterTypes,
  getHookParams,
  getMutationParams,
  getMutationReturn,
  getQueryReturn,
  isReactQueryMutation,
  isReactQueryQuery,
} from "../utils/react-query-utils.js"
import { render } from "./render.js"

const files = {
  "index.ts": `
export interface Response<T> { data: T }
export interface UseMutationOptions<TData, TError, TVariables> {
  a: TData; b: TError; c: TVariables
}
export interface UseMutationResult<TData, TError> { a: TData; b: TError }
export interface UseQueryOptionsWrapper<TData, TError> { a: TData; b: TError }

export interface CartRes {
  /** The cart's ID. */
  id: string
}
export interface CreateCartReq {
  /** The region's ID. */
  region_id: string
}

/**
 * Create a cart.
 * @typeParamDefinition CreateCartReq - The cart's details.
 */
export declare function useCreateCart(
  storeId: string,
  options?: UseMutationOptions<Response<CartRes>, Error, CreateCartReq>
): UseMutationResult<Response<CartRes>, Error>

export declare function useCart(
  id: string,
  options?: UseQueryOptionsWrapper<Response<CartRes>, Error>
): CartRes

export declare function run(id: string): void
`,
}

const renderHooks = async () => {
  const { project, output } = await render({
    files,
    options: {
      formatting: {
        "*": { parameterStyle: "component", parameterComponent: "TypeList" },
      },
    },
  })
  const getSignature = (name: string): SignatureReflection =>
    (project.getChildByName(name) as DeclarationReflection).signatures![0]

  return {
    project,
    output,
    mutation: getSignature("useCreateCart"),
    query: getSignature("useCart"),
    other: getSignature("run"),
  }
}

describe("react-query hooks", () => {
  it("finds the type of hooks", async () => {
    const { mutation, query, other } = await renderHooks()

    expect([mutation, query, other].map(isReactQueryMutation)).toEqual([
      true,
      false,
      false,
    ])
    expect([mutation, query, other].map(isReactQueryQuery)).toEqual([
      false,
      true,
      false,
    ])
  })

  it("retrieves the parameters and returned data", async () => {
    const { project, mutation, query, other } = await renderHooks()
    const getOptions = (signatureReflection: SignatureReflection) => ({
      signatureReflection,
      project,
    })

    expect(getHookParams(mutation).map(({ name }) => name)).toEqual(["storeId"])
    expect(getHookParams(query).map(({ name }) => name)).toEqual(["id"])
    expect(getHookParams(other)).toEqual([])

    expect(getMutationParams(getOptions(mutation))).toMatchObject([
      {
        name: "CreateCartReq",
        description: "The cart's details.",
        children: [{ name: "region_id" }],
      },
    ])
    expect(getMutationReturn(getOptions(mutation))).toMatchObject([
      { name: "CartRes", children: [{ name: "id" }] },
    ])
    expect(getQueryReturn(getOptions(query))).toMatchObject([
      { name: "id", description: "The cart's ID." },
    ])
    expect(getMutationParams(getOptions(query))).toEqual([])
    expect(getMutationReturn(getOptions(query))).toEqual([])
    expect(getQueryReturn(getOptions(mutation))).toEqual([])
  })

  it("renders the hooks' sections", async () => {
    const { output } = await renderHooks()

    expect(output["README.md"].match(/(Hook|Mutation|Query) \w.*$/gm)).toEqual([
      "Hook Parameters",
      "Query Returned Data",
      "Hook Parameters",
      "Mutation Function Parameters",
      "Mutation Function Returned Data",
    ])
  })

  it("removes constructors and void parameters", () => {
    const createItem = (name: string) => ({
      name,
      type: "",
      expandable: false,
    })

    expect(
      cleanUpParameterTypes([
        createItem("void"),
        { ...createItem("a"), children: [createItem("constructor")] },
      ])
    ).toEqual([{ ...createItem("a"), children: [] }])
  })
})
