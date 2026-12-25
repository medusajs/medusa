import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { Container, Heading, Text, clx } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { NavLink, Outlet } from "react-router-dom"

import { LayoutComposer } from "../../../components/layout-composer"
import { useEventSubscribers, useEventSummary } from "../../../hooks/api/events"
import { EVENTS_PATH } from "../common/constants"

export const EventList = () => {
  const { t } = useTranslation()
  const { summary } = useEventSummary()
  const { subscribers } = useEventSubscribers()

  const tabs = [
    {
      to: EVENTS_PATH,
      label: t("events.tabs.failed"),
      count: summary?.failed,
    },
    {
      to: `${EVENTS_PATH}/queue`,
      label: t("events.tabs.queue"),
      count:
        summary &&
        Object.values(summary.states).reduce((sum, count) => sum + count, 0),
    },
    {
      to: `${EVENTS_PATH}/delivered`,
      label: t("events.tabs.delivered"),
    },
    {
      to: `${EVENTS_PATH}/subscribers`,
      label: t("events.tabs.subscribers"),
      count: subscribers?.length,
    },
  ]

  return (
    <LayoutComposer
      widgetsZonePrefix="event.list"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      hasOutlet={false}
      sections={{
        main: (
          <LayoutComposer.Entry id="EventList">
            <Container className="divide-y p-0">
              <div className="flex flex-col gap-y-4 px-6 pt-4">
                <div>
                  <Heading>{t("events.domain")}</Heading>
                  <Text size="small" className="text-ui-fg-subtle">
                    {t("events.subtitle")}
                  </Text>
                </div>
                <nav className="flex gap-x-4 overflow-x-auto">
                  {tabs.map(({ to, label, count }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end
                      className={({ isActive }) =>
                        clx(
                          "txt-compact-small-plus transition-fg flex shrink-0 items-center gap-x-1.5 border-b-2 pt-1 pb-3 outline-none",
                          "focus-visible:shadow-borders-focus rounded-t-sm",
                          isActive
                            ? "border-ui-fg-base text-ui-fg-base"
                            : "text-ui-fg-subtle hover:text-ui-fg-base border-transparent"
                        )
                      }
                    >
                      {label}
                      {count !== undefined && (
                        <span className="text-ui-fg-muted">{count}</span>
                      )}
                    </NavLink>
                  ))}
                </nav>
              </div>
              <Outlet />
            </Container>
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}
