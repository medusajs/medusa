/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-10",
  title: "Image transformation formats setting removed",
  summary:
    "The storefront's Image Transformation settings no longer let you choose which output formats are allowed.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796918760/Cloud%20Changelog/december-10-2026-a4a2a3.png",
  content: `- The **Image Transformation** section of an environment's **Storefront** page no longer has a **Formats** field. Previously, you could use checkboxes to choose whether image transformations could output AVIF and WebP images. The allowed origins, widths, and qualities fields are unchanged.`,
}
