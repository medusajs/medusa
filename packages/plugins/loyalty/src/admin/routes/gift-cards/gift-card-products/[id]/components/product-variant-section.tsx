import { usePermissions } from "@medusajs/dashboard/hooks";
import { PencilSquare, Trash } from "@medusajs/icons";
import { HttpTypes } from "@medusajs/types";
import {
  Badge,
  Container,
  createDataTableColumnHelper,
  DataTableAction,
  DataTableCellContext,
  Tooltip,
  usePrompt,
} from "@medusajs/ui";
import { keepPreviousData } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../../../../components/data-table";
import { useDataTableDateColumns } from "../../../../../components/data-table/helpers/general/use-data-table-date-columns";
import {
  useDeleteVariantLazy,
  useProductVariants,
} from "../../../../../hooks/api/products";
import { useDataTableDateFilters } from "../../../../../hooks/common/use-data-table-date-filters";
import { useQueryParams } from "../../../../../hooks/common/use-query-params";
import {
  DELETE_GIFT_CARD_DENOMINATION_PERMISSIONS,
  EDIT_GIFT_CARD_DENOMINATIONS_PERMISSIONS,
  EDIT_GIFT_CARD_PRICES_PERMISSIONS,
} from "../../../../../lib/permissions";

type ProductVariantSectionProps = {
  product: HttpTypes.AdminProduct;
};

const PAGE_SIZE = 10;
const PREFIX = "pv";

export const ProductVariantSection = ({
  product,
}: ProductVariantSectionProps) => {
  const { t } = useTranslation();
  const {
    q,
    order,
    offset,
    allow_backorder,
    manage_inventory,
    created_at,
    updated_at,
  } = useQueryParams(
    [
      "q",
      "order",
      "offset",
      "manage_inventory",
      "allow_backorder",
      "created_at",
      "updated_at",
    ],
    PREFIX
  );

  const { hasAllPermissions } = usePermissions();
  const canEditDenominations = hasAllPermissions(
    EDIT_GIFT_CARD_DENOMINATIONS_PERMISSIONS
  );
  const canEditPrices = hasAllPermissions(EDIT_GIFT_CARD_PRICES_PERMISSIONS);
  const canDeleteDenomination = hasAllPermissions(
    DELETE_GIFT_CARD_DENOMINATION_PERMISSIONS
  );

  const columns = useColumns(product, canDeleteDenomination);
  const filters = useFilters();

  const { variants, count, isPending, isError, error } = useProductVariants(
    product.id,
    {
      q,
      order: order ? order : "variant_rank",
      offset: offset ? parseInt(offset) : undefined,
      limit: PAGE_SIZE,
      allow_backorder: allow_backorder
        ? JSON.parse(allow_backorder)
        : undefined,
      manage_inventory: manage_inventory
        ? JSON.parse(manage_inventory)
        : undefined,
      created_at: created_at ? JSON.parse(created_at) : undefined,
      updated_at: updated_at ? JSON.parse(updated_at) : undefined,
      fields: "title,*options,created_at,updated_at",
    },
    {
      placeholderData: keepPreviousData,
    }
  );

  if (isError) {
    throw error;
  }

  return (
    <Container className="divide-y p-0">
      <DataTable
        data={variants}
        columns={columns}
        filters={filters}
        rowCount={count}
        getRowId={(row) => row.id}
        pageSize={PAGE_SIZE}
        isLoading={isPending}
        heading={t("giftCardProducts.denominations.label")}
        emptyState={{
          empty: {
            heading: t("giftCardProducts.denominations.emptyHeading"),
            description: t("giftCardProducts.denominations.emptyDescription"),
          },
        }}
        actions={[
          ...(canEditDenominations
            ? [
                {
                  label: t("giftCardProducts.denominations.edit"),
                  to: `denominations`,
                },
              ]
            : []),
          ...(canEditPrices
            ? [
                {
                  label: t("products.editPrices"),
                  to: `prices`,
                },
              ]
            : []),
        ]}
        actionMenu={
          canEditPrices
            ? {
                groups: [
                  {
                    actions: [
                      {
                        label: t("products.editPrices"),
                        to: `prices`,
                        icon: <PencilSquare />,
                      },
                    ],
                  },
                ],
              }
            : undefined
        }
        prefix={PREFIX}
      />
    </Container>
  );
};

const columnHelper =
  createDataTableColumnHelper<HttpTypes.AdminProductVariant>();

const useColumns = (
  product: HttpTypes.AdminProduct,
  canDeleteDenomination: boolean
) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mutateAsync } = useDeleteVariantLazy(product.id);
  const prompt = usePrompt();
  const [searchParams] = useSearchParams();

  const tableSearchParams = useMemo(() => {
    const filtered = new URLSearchParams();
    for (const [key, value] of searchParams.entries()) {
      if (key.startsWith(`${PREFIX}_`)) {
        filtered.append(key, value);
      }
    }
    return filtered;
  }, [searchParams]);

  const dateColumns = useDataTableDateColumns<HttpTypes.AdminProductVariant>();

  const handleDelete = useCallback(
    async (id: string, title: string) => {
      const res = await prompt({
        title: t("general.areYouSure"),
        description: t("giftCardProducts.denominations.deleteWarning", {
          title,
        }),
        confirmText: t("actions.delete"),
        cancelText: t("actions.cancel"),
      });

      if (!res) {
        return;
      }

      await mutateAsync({ variantId: id });
    },
    [t, mutateAsync, prompt]
  );

  const optionColumns = useMemo(() => {
    if (!product?.options) {
      return [];
    }

    return product.options.map((option) => {
      return columnHelper.display({
        id: option.id,
        header: option.title,
        cell: ({ row }) => {
          const variantOpt = row.original.options?.find(
            (opt) => opt.option_id === option.id
          );

          if (!variantOpt) {
            return <span className="text-ui-fg-muted">-</span>;
          }

          return (
            <div className="flex items-center">
              <Tooltip content={variantOpt.value}>
                <Badge
                  size="2xsmall"
                  title={variantOpt.value}
                  className="inline-flex min-w-[20px] max-w-[140px] items-center justify-center overflow-hidden truncate"
                >
                  {variantOpt.value}
                </Badge>
              </Tooltip>
            </div>
          );
        },
      });
    });
  }, [product]);

  const getActions = useCallback(
    (ctx: DataTableCellContext<HttpTypes.AdminProductVariant, unknown>) => {
      const variant = ctx.row.original as HttpTypes.AdminProductVariant & {
        inventory_items: { inventory: HttpTypes.AdminInventoryItem }[];
      };

      const mainActions: DataTableAction<HttpTypes.AdminProductVariant>[] = [
        {
          icon: <Trash />,
          label: t("actions.delete"),
          onClick: () => handleDelete(variant.id, variant.title!),
        },
      ];

      return [mainActions];
    },
    [t, handleDelete, navigate, tableSearchParams]
  );

  return useMemo(() => {
    return [
      columnHelper.accessor("title", {
        header: t("fields.title"),
        enableSorting: false,
        sortAscLabel: t("general.ascending"),
        sortDescLabel: t("general.descending"),
      }),
      ...(canDeleteDenomination
        ? [
            columnHelper.action({
              actions: getActions,
            }),
          ]
        : []),
    ];
  }, [t, optionColumns, dateColumns, getActions, canDeleteDenomination]);
};

const useFilters = () => {
  const dateFilters = useDataTableDateFilters();

  return useMemo(() => {
    return [];
  }, [dateFilters]);
};
