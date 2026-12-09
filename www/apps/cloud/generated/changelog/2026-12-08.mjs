/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-08",
  title: "Storefront CDN and performance settings",
  summary:
    "Environments have a new Storefront page to turn on the Storefront CDN, Smart Placement, and tag cache regional replication for their storefront.",
  content: `- Each environment with a storefront now has a **Storefront** page in the sidebar, where you can turn on performance settings for the storefront. New storefront environments have the Storefront CDN and tag cache regional replication on by default. Changes apply from the next storefront deployment. Refer to [Storefront Settings](https://docs.medusajs.com/cloud/storefront/settings) for more details.
- You can turn on the Storefront CDN to serve your storefront's pages from the CDN when their \`Cache-Control\` headers allow it, and purge cached pages from your storefront's code with the \`@medusajs/cloud-storefront\` package. Refer to [Storefront CDN](https://docs.medusajs.com/cloud/storefront/settings#storefront-cdn) for more details.
- You can turn on Smart Placement to run your storefront close to your Medusa backend instead of close to your visitors. Refer to [Smart Placement](https://docs.medusajs.com/cloud/storefront/settings#smart-placement) for more details.
- You can turn on tag cache regional replication to keep copies of your Next.js storefront's cache tags in every region. Refer to [Tag Cache Regional Replication](https://docs.medusajs.com/cloud/storefront/settings#tag-cache-regional-replication) for more details.`,
}
