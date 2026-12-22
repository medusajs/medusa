import { Heading, Text, clx } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { NavLink } from "react-router-dom"
import { EXECUTIONS_PATH, JOBS_PATH } from "./execution"

export const WorkflowListHeader = ({ subtitle }: { subtitle: string }) => {
  const { t } = useTranslation()

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
      <div>
        <Heading>{t("workflowExecutions.domain")}</Heading>
        <Text className="text-ui-fg-subtle" size="small">
          {subtitle}
        </Text>
      </div>
      <nav className="flex gap-x-1">
        {[
          {
            to: EXECUTIONS_PATH,
            label: t("workflowExecutions.tabs.executions"),
          },
          { to: JOBS_PATH, label: t("workflowExecutions.tabs.jobs") },
        ].map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              clx(
                "txt-compact-small-plus transition-fg focus-visible:shadow-borders-focus rounded-full px-2.5 py-1 outline-none",
                isActive
                  ? "bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest"
                  : "text-ui-fg-subtle hover:text-ui-fg-base"
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
