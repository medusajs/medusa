/* eslint-disable @medusajs/widget-must-have-default-export, @medusajs/widget-must-export-config */
import { usePermissions } from "@medusajs/dashboard/hooks";
import { PencilSquare, Trash } from "@medusajs/icons";
import { AdminSalesChannel, HttpTypes } from "@medusajs/types";
import {
  Checkbox,
  Container,
  createDataTableColumnHelper,
  DataTableRowSelectionState,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { ActionMenu } from "../../components/action-menu";
import { DataTable } from "../../components/data-table";
import { useProducts } from "../../hooks/api/products";
import { useSalesChannelRemoveProducts } from "../../hooks/api/sales-channels";
import { useGeneralEmptyState } from "../../hooks/common/use-general-empty-state";
import { useGiftCardProductsFilters } from "../../hooks/query/use-gift-card-products-filters";
import { useProductTableColumns } from "./use-gift-card-products-table-columns";
import { useGiftCardProductsTableQuery } from "./use-gift-card-products-table-query";

const PAGE_SIZE = 10;

const MANAGE_CHANNEL_PRODUCTS_PERMISSIONS = [
  "sales_channel:update",
  "product:update",
] as const;

const useCanManageChannelProducts = () => {
  const { hasAllPermissions } = usePermissions();

  return hasAllPermissions([...MANAGE_CHANNEL_PRODUCTS_PERMISSIONS]);
};

type SalesChannelGiftCardsSectionProps = {
  salesChannel: AdminSalesChannel;
};

export const SalesChannelGiftCardsSection = ({
  salesChannel,
}: SalesChannelGiftCardsSectionProps) => {
  const { t } = useTranslation();
  const [rowSelection, setRowSelection] = useState<DataTableRowSelectionState>({});
  const { searchParams, raw } = useGiftCardProductsTableQuery({
    pageSize: PAGE_SIZE,
  });

  const {
    products,
    count,
    isPending: isLoading,
    isError,
    error,
  } = useProducts({
    ...searchParams,
    sales_channel_id: [salesChannel.id],
    is_giftcard: true,
  });
  const canManageProducts = useCanManageChannelProducts();
  const columns = useColumns({ salesChannel, canManageProducts });
  const filters = useGiftCardProductsFilters();
  const { mutateAsync } = useSalesChannelRemoveProducts(salesChannel.id);
  const prompt = usePrompt();

  const handleRemove = async () => {
    const ids = Object.keys(rowSelection);

    const result = await prompt({
      title: t("general.areYouSure"),
      description: t("giftCardProducts.removeWarning", {
        count: ids.length,
        salesChannel: salesChannel.name,
      }),
      confirmText: t("actions.remove"),
      cancelText: t("actions.cancel"),
    });

    if (!result) {
      return;
    }

    await mutateAsync(ids, {
      onSuccess: () => {
        toast.success(t("giftCardProducts.removeSuccessToast"));
        setRowSelection({});
      },
      onError: (error: { message: string }) => {
        toast.error(error.message);
      },
    });
  };

  if (isError) {
    throw error;
  }

  const emptyState = useGeneralEmptyState();

  return (
    <Container className="divide-y p-0">
      <DataTable
        heading={t("giftCardProducts.domain")}
        data={products ?? []}
        columns={columns}
        pageSize={PAGE_SIZE}
        commands={
          canManageProducts
            ? [
                {
                  action: handleRemove,
                  label: t("actions.remove"),
                  shortcut: "r",
                },
              ]
            : []
        }
        rowCount={count}
        pagination
        search
        rowHref={(row: any) =>
          `/gift-cards/gift-card-products/${row.original.id}`
        }
        filters={filters}
        navigateTo={(row: HttpTypes.AdminProduct) => `/products/${row.id}`}
        isLoading={isLoading}
        orderBy={[
          { key: "title", label: t("fields.title") },
          { key: "status", label: t("fields.status") },
          { key: "created_at", label: t("fields.createdAt") },
          { key: "updated_at", label: t("fields.updatedAt") },
        ]}
        queryObject={raw}
        emptyState={emptyState}
        actions={
          canManageProducts
            ? [
                {
                  label: t("actions.add"),
                  to: `/gift-cards/gift-card-products/${salesChannel.id}/add-gift-card-products`,
                },
              ]
            : []
        }
      />
    </Container>
  );
};

const columnHelper = createDataTableColumnHelper<HttpTypes.AdminProduct>();

const useColumns = ({
  salesChannel,
  canManageProducts,
}: {
  salesChannel: AdminSalesChannel;
  canManageProducts: boolean;
}) => {
  const base = useProductTableColumns();

  return useMemo(
    () => [
      ...(canManageProducts ? [selectColumn] : []),
      ...base,
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => {
          return (
            <div className="flex items-center justify-end">
              <ProductListCellActions
                productId={row.original.id}
                salesChannelId={salesChannel.id}
                canManageProducts={canManageProducts}
              />
            </div>
          );
        },
      }),
    ],
    [base, canManageProducts]
  );
};

const selectColumn = columnHelper.display({
  id: "select",
  header: ({ table }) => {
    return (
      <Checkbox
        checked={
          !table.getIsAllPageRowsSelected() &&
          table.getIsSomePageRowsSelected()
            ? "indeterminate"
            : table.getIsAllPageRowsSelected()
        }
        onCheckedChange={(value) =>
          table.getRowModel().rows.forEach((row) => {
            row.toggleSelected(!!value);
          })
        }
      />
    );
  },
  cell: ({ row }) => {
    return (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        onClick={(e) => {
          e.stopPropagation();
        }}
      />
    );
  },
});

const ProductListCellActions = ({
  salesChannelId,
  productId,
  canManageProducts,
}: {
  productId: string;
  salesChannelId: string;
  canManageProducts: boolean;
}) => {
  const { t } = useTranslation();
  const { mutateAsync } = useSalesChannelRemoveProducts(salesChannelId);

  const onRemove = async () => {
    await mutateAsync([productId], {
      onSuccess: () => {
        toast.success(t("giftCardProducts.removeSuccessToast"));
      },
      onError: (e: { message: string }) => {
        toast.error(e.message);
      },
    });
  };

  return (
    <ActionMenu
      groups={[
        {
          actions: [
            {
              icon: <PencilSquare />,
              label: t("actions.edit"),
              to: `/gift-cards/gift-card-products/${productId}`,
            },
          ],
        },
        {
          actions: canManageProducts
            ? [
                {
                  icon: <Trash />,
                  label: t("actions.remove"),
                  onClick: onRemove,
                },
              ]
            : [],
        },
      ]}
    />
  );
};
