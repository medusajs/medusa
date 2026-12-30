import { HttpTypes } from "@medusajs/types";
import { useTranslation } from "react-i18next";
import { PlaceholderCell } from "../../placeholder-cell";

type VariantCellProps = {
  variants?: HttpTypes.AdminProductVariant[] | null;
};

export const VariantCell = ({ variants }: VariantCellProps) => {
  const { t } = useTranslation();

  if (!variants || !variants.length) {
    return <PlaceholderCell />;
  }

  return (
    <div className="flex h-full w-full items-center overflow-hidden">
      <span className="truncate">
        {t("giftCardProducts.denominations.count", { count: variants.length })}
      </span>
    </div>
  );
};

export const VariantHeader = () => {
  const { t } = useTranslation();
  return (
    <div className="flex h-full w-full items-center">
      <span>{t("giftCardProducts.denominations.label")}</span>
    </div>
  );
};
