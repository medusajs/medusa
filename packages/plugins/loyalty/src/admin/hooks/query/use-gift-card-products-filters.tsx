import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDataTableDateFilters } from "../common/use-data-table-date-filters";

const useGiftCardProductStatusFilterOptions = () => {
  const { t } = useTranslation();
  return useMemo(() => {
    const options: { label: string; value: string }[] = [
      {
        label: t("products.productStatus.draft"),
        value: "draft",
      },
      {
        label: t("products.productStatus.proposed"),
        value: "proposed",
      },
      {
        label: t("products.productStatus.published"),
        value: "published",
      },
      {
        label: t("products.productStatus.rejected"),
        value: "rejected",
      },
    ];

    return options?.map(({ label, value }) => ({
      label,
      value,
    }));
  }, [t]);
};

export const useGiftCardProductsFilters = () => {
  const dateFilterOptions = useDataTableDateFilters();
  const giftCardProductStatusFilterOptions =
    useGiftCardProductStatusFilterOptions();

  return useMemo(() => {
    return [...dateFilterOptions];
  }, [giftCardProductStatusFilterOptions]);
};
