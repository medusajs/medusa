import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { useLoaderData, useParams } from "react-router-dom"

import { SingleColumnPageSkeleton } from "../../../components/common/skeleton"
import { LayoutComposer } from "../../../components/layout-composer"
import { useFailedEvent } from "../../../hooks/api/events"
import { EventGeneralSection } from "./components/event-general-section"
import { EventPayloadSection } from "./components/event-payload-section"
import { EventSubscribersSection } from "./components/event-subscribers-section"
import { failedEventLoader } from "./loader"

export const FailedEventDetail = () => {
  const { id } = useParams()
  const initialData = useLoaderData() as Awaited<
    ReturnType<typeof failedEventLoader>
  >
  const { event, isPending, isError, error } = useFailedEvent(id!, {
    initialData,
  })

  if (isError) {
    throw error
  }

  if (isPending || !event) {
    return <SingleColumnPageSkeleton sections={3} />
  }

  return (
    <LayoutComposer
      widgetsZonePrefix="event.details"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      data={event}
      sections={{
        main: (
          <>
            <LayoutComposer.Entry id="EventGeneralSection">
              <EventGeneralSection event={event} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="EventSubscribersSection">
              <EventSubscribersSection event={event} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="EventPayloadSection">
              <EventPayloadSection key={event.id} event={event} />
            </LayoutComposer.Entry>
          </>
        ),
      }}
    />
  )
}
