import { readFileSync } from "fs"
import { DeclarationReflection } from "typedoc"
import { MedusaEvent } from "types"
import { describe, expect, it } from "vitest"
import { EventsResolver } from "../events-resolver.js"
import { convert } from "./project.js"
import { getTag } from "./tree.js"

const events: MedusaEvent[] = JSON.parse(
  readFileSync(
    new URL("../../../../generated/events-output.json", import.meta.url),
    "utf-8"
  )
)
const event = events.find(({ workflows }) => workflows.length > 1)!

async function convertEvents(enableEventsResolver: boolean) {
  const { project } = await convert({
    load: (app) => {
      new EventsResolver(app)
    },
    options: { enableEventsResolver },
    files: {
      "index.ts": `
export const ${event.parentName} = {
  ${event.propertyName}: "${event.name}",
  UNKNOWN_EVENT: "unknown",
}
export const OtherEvents = { ${event.propertyName}: "other" }
`,
    },
  })

  return (parent: string, name: string) => {
    const { type } = project.getChildByName(parent) as DeclarationReflection
    return type?.type === "reflection"
      ? type.declaration.getChildByName(name)?.comment
      : undefined
  }
}

describe("EventsResolver", () => {
  it("adds the name and workflows of events", async () => {
    const getComment = await convertEvents(true)
    const comment = getComment(event.parentName, event.propertyName)

    expect(getTag(comment, "@eventName")).toBe(event.name)
    expect(getTag(comment, "@workflows")).toBe(event.workflows.join(", "))
  })

  it("ignores unknown events and variables", async () => {
    const getComment = await convertEvents(true)

    expect(getComment(event.parentName, "UNKNOWN_EVENT")).toBeUndefined()
    expect(getComment("OtherEvents", event.propertyName)).toBeUndefined()
  })

  it("does nothing if disabled", async () => {
    const getComment = await convertEvents(false)

    expect(getComment(event.parentName, event.propertyName)).toBeUndefined()
  })
})
