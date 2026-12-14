/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-08",
  title: "CDN caching and performance settings",
  summary:
    "Environments have a new Storefront page to turn on CDN caching, Smart Placement, and tag cache regional replication for their storefront.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796728847/Cloud%20Changelog/december-8-2026-780ecc.png",
  content: `- Each environment with a storefront now has a **Storefront** page in the sidebar, where you can turn on performance settings for the storefront. New storefront environments have CDN caching and tag cache regional replication on by default. Changes apply from the next storefront deployment. Refer to [Storefront Settings](https://docs.medusajs.com/cloud/storefront/settings) for more details.
- You can turn on CDN caching to serve your storefront's pages from the CDN when their \`Cache-Control\` headers allow it, and purge cached pages from your storefront's code with the \`@medusajs/storefront\` package. Refer to [CDN Caching](https://docs.medusajs.com/cloud/storefront/settings#cdn-caching) for more details.
- You can turn on Smart Placement to run your storefront close to your Medusa backend instead of close to your visitors. Refer to [Smart Placement](https://docs.medusajs.com/cloud/storefront/settings#smart-placement) for more details.
- You can turn on tag cache regional replication to keep copies of your Next.js storefront's cache tags in every region. Refer to [Tag Cache Regional Replication](https://docs.medusajs.com/cloud/storefront/settings#tag-cache-regional-replication) for more details.`,
}
