import { ExclamationCircle } from "@medusajs/icons"
import { Container, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { usePermissions } from "../../providers/permissions-provider"

export interface NoPermissionsProps {
  /**
   * Whether the current user has at least one role assigned. When `false`,
   * the page asks the user to request a role from an administrator.
   *
   * @defaultValue true
   */
  hasRoleAssignment?: boolean
}

export const NoPermissions = ({
  hasRoleAssignment = true,
}: NoPermissionsProps) => {
  const { t } = useTranslation()

  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <Container className="max-w-md">
        <div className="flex flex-col items-center gap-y-4 py-8 text-center">
          <div className="bg-ui-bg-subtle flex h-12 w-12 items-center justify-center rounded-full">
            <ExclamationCircle className="text-ui-fg-muted" />
          </div>
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">{t("permissions.noPermissions.title")}</Heading>
            <Text className="text-ui-fg-subtle">
              {hasRoleAssignment
                ? t("permissions.noPermissions.description")
                : t("permissions.noPermissions.noRoleDescription")}
            </Text>
          </div>
        </div>
      </Container>
    </div>
  )
}

/**
 * Route component for `/no-permissions`. Derives whether the current user has
 * any role assigned from their policy and passes it to `NoPermissions`.
 */
export const NoPermissionsRoute = () => {
  const { policy } = usePermissions()

  // Without a policy (still loading, or RBAC isn't installed) we can't tell,
  // so keep the default message.
  const hasRoleAssignment = policy ? !!policy.roles?.length : true

  return <NoPermissions hasRoleAssignment={hasRoleAssignment} />
}
