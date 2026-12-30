import { PlusMini, Trash } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Checkbox, Container, Heading, toast, usePrompt } from "@medusajs/ui"
import {
  ColumnDef,
  RowSelectionState,
  createColumnHelper,
} from "@tanstack/react-table"
import { DataTableFeatures } from "../../../../../components/table/data-table/data-table-features"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ActionMenu } from "../../../../../components/common/action-menu"
import { _DataTable } from "../../../../../components/table/data-table"
import { useUpdateRegion } from "../../../../../hooks/api/regions"
import { useDataTable } from "../../../../../hooks/use-data-table"
import { useRegionPermissions } from "../../../../../hooks/use-resource-permissions"
import { useCountries } from "../../../common/hooks/use-countries"
import { useCountryTableColumns } from "../../../common/hooks/use-country-table-columns"
import { useCountryTableQuery } from "../../../common/hooks/use-country-table-query"
import {
  StaticCountry,
  getCountryDisplayName,
} from "../../../../../lib/data/countries"

type RegionCountrySectionProps = {
  region: HttpTypes.AdminRegion
}

const PREFIX = "c"
const PAGE_SIZE = 10

export const RegionCountrySection = ({ region }: RegionCountrySectionProps) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { canUpdate } = useRegionPermissions()

  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})

  const { searchParams, raw } = useCountryTableQuery({
    pageSize: PAGE_SIZE,
    prefix: PREFIX,
  })
  const { countries, count } = useCountries({
    countries: (region.countries || []) as StaticCountry[],
    ...searchParams,
  })

  const columns = useColumns(canUpdate)

  const { table } = useDataTable({
    data: countries || [],
    columns,
    count,
    enablePagination: true,
    enableRowSelection: canUpdate,
    getRowId: (row) => row.iso_2,
    pageSize: PAGE_SIZE,
    rowSelection: {
      state: rowSelection,
      updater: setRowSelection,
    },
    prefix: PREFIX,
    meta: {
      region,
    },
  })

  const { mutateAsync } = useUpdateRegion(region.id)

  const handleRemoveCountries = async () => {
    const ids = Object.keys(rowSelection).filter((k) => rowSelection[k])

    const res = await prompt({
      title: t("general.areYouSure"),
      description: t("regions.removeCountriesWarning", {
        count: ids.length,
      }),
      verificationText: t("actions.remove"),
      verificationInstruction: t("general.typeToConfirm"),
      cancelText: t("actions.cancel"),
      confirmText: t("actions.remove"),
    })

    if (!res) {
      return
    }

    const payload = region.countries
      ?.filter((c) => !ids.includes(c.iso_2!))
      .map((c) => c.iso_2!)

    await mutateAsync(
      {
        countries: payload,
      },
      {
        onSuccess: () => {
          toast.success(t("regions.toast.countries"))
        },
        onError: (e) => {
          toast.error(e.message)
        },
      }
    )
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{t("fields.countries")}</Heading>
        {canUpdate && (
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    label: t("regions.addCountries"),
                    icon: <PlusMini />,
                    to: "countries/add",
                  },
                ],
              },
            ]}
          />
        )}
      </div>
      <_DataTable
        table={table}
        columns={columns}
        pageSize={PAGE_SIZE}
        count={count}
        orderBy={[
          { key: "name", label: t("fields.name") },
          { key: "iso_2", label: t("fields.code") },
        ]}
        search
        pagination
        queryObject={raw}
        prefix={PREFIX}
        commands={
          canUpdate
            ? [
                {
                  action: handleRemoveCountries,
                  label: t("actions.remove"),
                  shortcut: "r",
                },
              ]
            : []
        }
      />
    </Container>
  )
}

const CountryActions = ({
  country,
  region,
}: {
  country: StaticCountry
  region: HttpTypes.AdminRegion
}) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { mutateAsync } = useUpdateRegion(region.id)

  const payload = region.countries
    ?.filter((c) => c.iso_2 && c.iso_2 !== country.iso_2)
    .map((c) => c.iso_2!)

  const handleRemove = async () => {
    const countryName = getCountryDisplayName(country)

    const res = await prompt({
      title: t("general.areYouSure"),
      description: t("regions.removeCountryWarning", {
        name: countryName,
      }),
      verificationText: countryName,
      verificationInstruction: t("general.typeToConfirm"),
      cancelText: t("actions.cancel"),
      confirmText: t("actions.remove"),
    })

    if (!res) {
      return
    }

    await mutateAsync(
      {
        countries: payload,
      },
      {
        onSuccess: () => {
          toast.success(t("regions.toast.countries"))
        },
        onError: (e) => {
          toast.error(e.message)
        },
      }
    )
  }

  return (
    <ActionMenu
      groups={[
        {
          actions: [
            {
              label: t("actions.remove"),
              onClick: handleRemove,
              icon: <Trash />,
            },
          ],
        },
      ]}
    />
  )
}

const columnHelper = createColumnHelper<DataTableFeatures, StaticCountry>()

const useColumns = (canUpdate: boolean) => {
  const base = useCountryTableColumns()

  return useMemo(
    () => [
      ...(canUpdate
        ? [
            columnHelper.display({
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
                      table.toggleAllPageRowsSelected(!!value)
                    }
                  />
                )
              },
              cell: ({ row }) => {
                return (
                  <Checkbox
                    checked={row.getIsSelected()}
                    onCheckedChange={(value) => row.toggleSelected(!!value)}
                    onClick={(e) => {
                      e.stopPropagation()
                    }}
                  />
                )
              },
            }),
          ]
        : []),
      ...base,
      ...(canUpdate
        ? [
            columnHelper.display({
              id: "actions",
              cell: ({ row, table }) => {
                const { region } = table.options.meta as {
                  region: HttpTypes.AdminRegion
                }

                return (
                  <CountryActions country={row.original} region={region} />
                )
              },
            }),
          ]
        : []),
    ],
    [base, canUpdate]
  ) as ColumnDef<DataTableFeatures, StaticCountry>[]
}
