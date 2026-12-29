import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { useLoaderData, useParams } from "react-router-dom"

import { SingleColumnPageSkeleton } from "../../../components/common/skeleton"
import { LayoutComposer } from "../../../components/layout-composer"
import { useDeliveredEvent } from "../../../hooks/api/events"
import { EventPayloadSection } from "../common/event-payload-section"
import { EventSubscribersSection } from "../common/event-subscribers-section"
import { EventGeneralSection } from "./components/event-general-section"
import { deliveredEventLoader } from "./loader"

export const DeliveredEventDetail = () => {
  const { id } = useParams()
  const initialData = useLoaderData() as Awaited<
    ReturnType<typeof deliveredEventLoader>
  >
  const { event, isPending, isError, error } = useDeliveredEvent(id!, {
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
      widgetsZonePrefix="delivered_event.details"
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
