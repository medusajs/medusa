/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-15",
  title: "Storefront image transformation",
  summary:
    "Storefronts can resize and convert images at the /medusa-cdn/images path, with per-environment limits and allowed origins.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797236656/Cloud%20Changelog/dec-14-9128ae.png",
  content: `- Storefronts can now resize and convert images, such as product images, at the \`/medusa-cdn/images/<options>/<source>\` path of their domain. Turn it on or off from the new **Image transformation** section of an environment's **Storefront** page. Medusa turns it on in new storefront environments. Refer to [Storefront Image Transformation](https://docs.medusajs.com/cloud/storefront/image-transformation) for more details.
- The **Image transformation** section also lets you add other domains to transform images from, and set the widths and qualities that the storefront transforms images to. Refer to [Storefront Image Transformation](https://docs.medusajs.com/cloud/storefront/image-transformation#configure-allowed-widths-and-qualities) for more details.`,
}
