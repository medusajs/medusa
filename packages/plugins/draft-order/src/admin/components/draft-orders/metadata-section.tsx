import { usePermissions } from "@medusajs/dashboard/hooks"
import { ArrowUpRightOnBox } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Badge, Container, Heading, IconButton } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { EDIT_DRAFT_ORDER_PERMISSIONS } from "../../lib/permissions"

interface MetadataSectionProps {
  order: HttpTypes.AdminOrder
}

export const MetadataSection = ({ order }: MetadataSectionProps) => {
  const { t } = useTranslation()
  const { hasAllPermissions } = usePermissions()
  const canEdit = hasAllPermissions(EDIT_DRAFT_ORDER_PERMISSIONS)

  return (
    <Container className="flex items-center justify-between">
      <div className="flex items-center gap-x-2">
        <Heading level="h2">{t("metadata.header")}</Heading>
        <Badge size="2xsmall" rounded="full">
          {t("metadata.numberOfKeys", {
            count: Object.keys(order.metadata || {}).length,
          })}
        </Badge>
      </div>
      {canEdit && (
        <IconButton
          variant="transparent"
          size="small"
          className="text-ui-fg-muted hover:text-ui-fg-subtle"
          asChild
        >
          <Link to="metadata">
            <ArrowUpRightOnBox />
          </Link>
        </IconButton>
      )}
    </Container>
  )
}
