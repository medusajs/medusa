import { usePermissions } from "@medusajs/dashboard/hooks";
import { PencilSquare, Trash } from "@medusajs/icons";
import { HttpTypes } from "@medusajs/types";
import { Container, Heading, StatusBadge, usePrompt } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ActionMenu } from "../../../../../components/action-menu";
import { SectionRow } from "../../../../../components/section-row";
import { useDeleteProduct } from "../../../../../hooks/api/products";

const productStatusColor = (status: string) => {
  switch (status) {
    case "draft":
      return "grey";
    case "proposed":
      return "orange";
    case "published":
      return "green";
    case "rejected":
      return "red";
    default:
      return "grey";
  }
};

type ProductGeneralSectionProps = {
  product: HttpTypes.AdminProduct;
};

export const ProductGeneralSection = ({
  product,
}: ProductGeneralSectionProps) => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const navigate = useNavigate();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("product:update");
  const canDelete = hasPermission("product:delete");

  const { mutateAsync } = useDeleteProduct(product.id);

  const handleDelete = async () => {
    const res = await prompt({
      title: t("general.areYouSure"),
      description: t("giftCardProducts.deleteWarning", {
        title: product.title,
      }),
      confirmText: t("actions.delete"),
      cancelText: t("actions.cancel"),
    });

    if (!res) {
      return;
    }

    await mutateAsync(undefined, {
      onSuccess: () => {
        navigate("..");
      },
    });
  };

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading>{product.title}</Heading>
        <div className="flex items-center gap-x-4">
          <StatusBadge
            color={productStatusColor(product.status)}
            className="capitalize"
          >
            {t(`products.productStatus.${product.status}`)}
          </StatusBadge>

          {(canUpdate || canDelete) && (
            <ActionMenu
              groups={[
                {
                  actions: canUpdate
                    ? [
                        {
                          label: t("actions.edit"),
                          to: "edit",
                          icon: <PencilSquare />,
                        },
                      ]
                    : [],
                },
                {
                  actions: canDelete
                    ? [
                        {
                          label: t("actions.delete"),
                          onClick: handleDelete,
                          icon: <Trash />,
                        },
                      ]
                    : [],
                },
              ]}
            />
          )}
        </div>
      </div>

      <SectionRow title={t("fields.description")} value={product.description} />
      <SectionRow title={t("fields.subtitle")} value={product.subtitle} />
      <SectionRow title={t("fields.handle")} value={`/${product.handle}`} />
    </Container>
  );
};
