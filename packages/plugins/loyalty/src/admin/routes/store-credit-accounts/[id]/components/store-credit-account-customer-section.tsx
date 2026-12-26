import { usePermissions } from "@medusajs/dashboard/hooks";
import { Container } from "@medusajs/ui";
import { User } from "@medusajs/icons";
import { useTranslation } from "react-i18next";

import { SidebarLink } from "../../../../components/sidebar-link";
import { useCustomer } from "../../../../hooks/api/customers";
import { Header } from "../../../../components/header";

function StoreCreditAccountCustomerSection({
  customerId,
}: {
  customerId?: string;
}) {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canReadCustomer = hasPermission("customer:read");

  const { customer, isPending } = useCustomer(customerId as string, undefined, {
    enabled: !!customerId && canReadCustomer,
  });

  if (!canReadCustomer || isPending || !customer) {
    return null;
  }

  return (
    <Container className="p-0">
      <Header title={t("fields.customer")} />

      <SidebarLink
        icon={<User />}
        key={customer.id}
        labelKey={customer.email || "N/A"}
        descriptionKey={
          !customer.first_name && !customer.last_name
            ? "N/A"
            : `${customer.first_name} ${customer.last_name}`
        }
        to={`/customers/${customer.id}`}
      />
    </Container>
  );
}

export default StoreCreditAccountCustomerSection;
