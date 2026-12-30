import { useDate } from "@medusajs/dashboard/hooks";
import {
  createDataTableColumnHelper,
  DataTableColumnDef,
  Tooltip,
} from "@medusajs/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

type EntityWithDates = {
  created_at: string;
  updated_at: string;
};

const columnHelper = createDataTableColumnHelper<EntityWithDates>();

export const useDataTableDateColumns = <TData extends EntityWithDates>() => {
  const { t } = useTranslation();
  const { getFullDate } = useDate();

  return useMemo(() => {
    return [
      columnHelper.accessor("created_at", {
        header: t("fields.createdAt"),
        cell: ({ row }) => {
          return (
            <Tooltip
              content={getFullDate({
                date: row.original.created_at,
                includeTime: true,
              })}
            >
              <span>{getFullDate({ date: row.original.created_at })}</span>
            </Tooltip>
          );
        },
        enableSorting: true,
        sortAscLabel: t("general.ascending"),
        sortDescLabel: t("general.descending"),
      }),
      columnHelper.accessor("updated_at", {
        header: t("fields.updatedAt"),
        cell: ({ row }) => {
          return (
            <Tooltip
              content={getFullDate({
                date: row.original.updated_at,
                includeTime: true,
              })}
            >
              <span>{getFullDate({ date: row.original.updated_at })}</span>
            </Tooltip>
          );
        },
        enableSorting: true,
        sortAscLabel: t("general.ascending"),
        sortDescLabel: t("general.descending"),
      }),
    ] as DataTableColumnDef<TData>[];
  }, [t, getFullDate]);
};
