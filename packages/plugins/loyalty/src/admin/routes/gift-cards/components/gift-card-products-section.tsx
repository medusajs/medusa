import { usePermissions } from "@medusajs/dashboard/hooks";
import { Tag } from "@medusajs/icons";
import { Container } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Header } from "../../../components/header";
import { NoRecords } from "../../../components/no-records";
import { SidebarLink } from "../../../components/sidebar-link";
import { useProducts } from "../../../hooks/api/products";

const GiftCardProductsSection = () => {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canCreateProduct = hasPermission("product:create");

  const { products: giftCardProducts, count = 0 } = useProducts({
    is_giftcard: true,
  });

  const slicedProducts = giftCardProducts?.slice(0, 3) ?? [];

  return (
    <Container className="p-0">
      <div className="flex items-center justify-between">
        <Header title={t("giftCardProducts.domain")} />

        {canCreateProduct && (
          <Link
            to={`/gift-cards/gift-card-products/create`}
            className="text-ui-fg-muted text-sm px-6"
          >
            {t("actions.create")}
          </Link>
        )}
      </div>

      {giftCardProducts?.length === 0 && (
        <NoRecords
          className="px-10 py-4 h-[200px]"
          title={t("giftCardProducts.section.emptyHeading")}
          message={t("giftCardProducts.section.emptyDescription")}
          action={
            canCreateProduct
              ? {
                  to: "/gift-cards/gift-card-products/create",
                  label: t("giftCardProducts.create"),
                }
              : undefined
          }
        />
      )}

      {slicedProducts.map((giftCardProduct) => (
        <SidebarLink
          to={`/gift-cards/gift-card-products/${giftCardProduct.id}`}
          labelKey={giftCardProduct.title}
          descriptionKey={giftCardProduct.title}
          icon={<Tag />}
        ></SidebarLink>
      ))}

      {count > 3 && (
        <Link
          to="/gift-cards/gift-card-products"
          className="text-ui-fg-muted text-sm px-6 py-4 flex items-center justify-center"
        >
          {t("giftCards.viewMore")}
        </Link>
      )}
    </Container>
  );
};

export default GiftCardProductsSection;
