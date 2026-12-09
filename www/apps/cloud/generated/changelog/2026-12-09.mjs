/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-09",
  title: "Local and hosted storefront payment keys",
  summary:
    "An environment's Payments page shows local development and hosted storefront publishable keys in separate tabs of the same card.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796826273/Cloud%20Changelog/december-9-2026-687062.png",
  content: `- The local development card on an environment's **Payments** page now has **Local** and **Hosted** tabs when both apply. The **Hosted** tab shows the **Storefront Publishable Key** card with the publishable key variables for storefronts hosted outside Cloud, now including \`PUBLIC_MEDUSA_PAYMENTS_PUBLISHABLE_KEY\`. When only one applies, the card shows it without tabs. Refer to [Storefronts Hosted Elsewhere](https://docs.medusajs.com/cloud/payments/environments#storefronts-hosted-elsewhere) for more details.`,
}
