import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RouteFocusModal } from "../../../../../components/modals";
import { useProduct } from "../../../../../hooks/api/products";
import { ProductMediaView } from "./components/product-media-view";

export const ProductMedia = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const { product, isLoading, isError, error } = useProduct(id!);

  const ready = !isLoading && product;

  if (isError) {
    throw error;
  }

  return (
    <RouteFocusModal>
      <RouteFocusModal.Title asChild>
        <span className="sr-only">{t("giftCardProducts.media.title")}</span>
      </RouteFocusModal.Title>

      <RouteFocusModal.Description asChild>
        <span className="sr-only">{t("giftCardProducts.media.edit")}</span>
      </RouteFocusModal.Description>

      {ready && <ProductMediaView product={product} />}
    </RouteFocusModal>
  );
};

export const handle = {
  permissions: ["product:read"],
};

export default ProductMedia;
