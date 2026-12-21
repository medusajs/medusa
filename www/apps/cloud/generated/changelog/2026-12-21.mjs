/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-21",
  title: "Separate freetext search read and write usage",
  summary: "The Usage settings now track freetext search reads and writes as two metrics, each with its own chart.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797821457/Cloud%20Changelog/december-21-2026-3a0cfc.png",
  content: `- The Usage settings now show freetext search usage as two separate metrics, **Freetext Search Writes** and **Freetext Search Reads**, each with its own chart, so you can monitor search read and write activity independently. Previously, the Usage settings combined all freetext search activity into a single metric. Refer to [Usage](/usage) for more details.`,
}
