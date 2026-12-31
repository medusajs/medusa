import { FetchError } from "@medusajs/js-sdk"
import { HttpTypes } from "@medusajs/types"
import {
  QueryKey,
  UseMutationOptions,
  UseQueryOptions,
  useMutation,
  useQuery,
} from "@tanstack/react-query"
import { sdk } from "../../lib/client"
import { queryClient } from "../../lib/query-client"
import { queryKeysFactory } from "../../lib/query-key-factory"
import { productsQueryKeys, variantsQueryKeys } from "./products"

const ASSETS_QUERY_KEY = "assets" as const
const _assetsQueryKeys = queryKeysFactory(ASSETS_QUERY_KEY)

export const assetsQueryKeys = {
  ..._assetsQueryKeys,
  references: (id: string, query?: HttpTypes.AdminAssetReferenceParams) =>
    [..._assetsQueryKeys.detail(id), "references", { query }] as const,
}

export const useAsset = (
  id: string,
  query?: HttpTypes.AdminAssetParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminAssetResponse,
      FetchError,
      HttpTypes.AdminAssetResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { data, ...rest } = useQuery({
    queryKey: assetsQueryKeys.detail(id, query),
    queryFn: async () => sdk.admin.asset.retrieve(id, query),
    ...options,
  })

  return { ...data, ...rest }
}

export const useAssets = (
  query?: HttpTypes.AdminAssetListParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminAssetListResponse,
      FetchError,
      HttpTypes.AdminAssetListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { data, ...rest } = useQuery({
    queryKey: assetsQueryKeys.list(query),
    queryFn: async () => sdk.admin.asset.list(query),
    ...options,
  })

  return { ...data, ...rest }
}

export const useAssetReferences = (
  id: string,
  query?: HttpTypes.AdminAssetReferenceParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminAssetReferencesResponse,
      FetchError,
      HttpTypes.AdminAssetReferencesResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { data, ...rest } = useQuery({
    queryKey: assetsQueryKeys.references(id, query),
    queryFn: async () => sdk.admin.asset.listReferences(id, query),
    ...options,
  })

  return { ...data, ...rest }
}

export const useCreateAssets = (
  options?: UseMutationOptions<
    HttpTypes.AdminFileListResponse,
    FetchError,
    HttpTypes.AdminUploadFile
  >
) => {
  return useMutation({
    mutationFn: async (payload) => sdk.admin.upload.create(payload),
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.lists() })

      options?.onSuccess?.(data, variables, onMutateResult, context)
    },
    ...options,
  })
}

export const useUpdateAsset = (
  id: string,
  query?: HttpTypes.AdminAssetParams,
  options?: UseMutationOptions<
    HttpTypes.AdminAssetResponse,
    FetchError,
    HttpTypes.AdminUpdateAsset
  >
) => {
  return useMutation({
    mutationFn: async (payload) => sdk.admin.asset.update(id, payload, query),
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.lists() })
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.detail(id) })

      options?.onSuccess?.(data, variables, onMutateResult, context)
    },
    ...options,
  })
}

export const useDeleteAsset = (
  { id, file_id }: Pick<HttpTypes.AdminAsset, "id" | "file_id">,
  options?: UseMutationOptions<
    HttpTypes.AdminFileDeleteResponse,
    FetchError,
    void
  >
) => {
  return useMutation({
    mutationFn: async () => sdk.admin.upload.delete(file_id),
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.lists() })
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.detail(id) })

      options?.onSuccess?.(data, variables, onMutateResult, context)
    },
    ...options,
  })
}

export const useDeleteAssetLazy = (
  options?: UseMutationOptions<
    HttpTypes.AdminFileDeleteResponse,
    FetchError,
    Pick<HttpTypes.AdminAsset, "id" | "file_id">
  >
) => {
  return useMutation({
    mutationFn: async ({ file_id }) => sdk.admin.upload.delete(file_id),
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.lists() })
      queryClient.invalidateQueries({
        queryKey: assetsQueryKeys.detail(variables.id),
      })

      options?.onSuccess?.(data, variables, onMutateResult, context)
    },
    ...options,
  })
}

export const useDeleteAssetReference = (
  assetId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminAssetReferenceDeleteResponse,
    FetchError,
    string
  >
) => {
  return useMutation({
    // The ID of the asset reference itself, not of the record that uses the asset.
    mutationFn: async (referenceId) =>
      sdk.admin.asset.deleteReference(assetId, referenceId),
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: assetsQueryKeys.all })
      // Deleting a product image's reference removes the image from its product and the product's variants.
      queryClient.invalidateQueries({ queryKey: productsQueryKeys.lists() })
      queryClient.invalidateQueries({ queryKey: productsQueryKeys.details() })
      queryClient.invalidateQueries({ queryKey: variantsQueryKeys.all })

      options?.onSuccess?.(data, variables, onMutateResult, context)
    },
    ...options,
  })
}
