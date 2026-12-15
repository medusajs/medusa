/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-15",
  title: "Storefront image transformation and agent access",
  summary:
    "Storefronts can resize and convert images at the /medusa-cdn/images path, and MCP connectors can access agent environments.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797339836/Cloud%20Changelog/december-15-2026-41345d.png",
  content: `- Storefronts can now resize and convert images, such as product images, at the \`/medusa-cdn/images/<options>/<source>\` path of their domain. Turn it on or off from the new **Image transformation** section of an environment's **Storefront** page. Medusa turns it on in new storefront environments. Refer to [Storefront Image Transformation](https://docs.medusajs.com/cloud/storefront/image-transformation) for more details.
- The **Image transformation** section also lets you add other domains to transform images from, and set the widths and qualities that the storefront transforms images to. Refer to [Storefront Image Transformation](https://docs.medusajs.com/cloud/storefront/image-transformation#configure-allowed-widths-and-qualities) for more details.
- The OAuth consent page now shows an **Agents** row that describes the access a connected AI tool gets to your agent environments. Refer to [Medusa MCP](https://docs.medusajs.com/cloud/ai-toolkit/medusa-mcp#approve-the-connection) for more details.
- You can now save a connector's access in the **MCP and Connectors** settings without selecting any environment, since the connector keeps its access to your agent environments. Previously, the drawer required at least one selected environment. Refer to [MCP and Connectors](https://docs.medusajs.com/cloud/organizations/connections#change-environments-and-access) for more details.`,
}
