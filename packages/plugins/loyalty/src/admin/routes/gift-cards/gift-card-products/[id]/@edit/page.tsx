import { Heading } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { RouteDrawer } from "../../../../../components/modals";
import { useProduct } from "../../../../../hooks/api/products";
import { GiftCardProductEditForm } from "./components/gift-card-product-edit-form";

export const GiftCardProductEdit = () => {
  const { t } = useTranslation();
  const { id } = useParams();

  const { product, isLoading, isError, error } = useProduct(id!, {});

  if (isError) {
    throw error;
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("giftCardProducts.edit")}</Heading>
        </RouteDrawer.Title>

        <RouteDrawer.Description className="sr-only">
          {t("giftCardProducts.editDescription")}
        </RouteDrawer.Description>
      </RouteDrawer.Header>

      {!isLoading && product && <GiftCardProductEditForm product={product} />}
    </RouteDrawer>
  );
};

export const handle = {
  permissions: ["product:read", "product:update"],
};

export default GiftCardProductEdit;
