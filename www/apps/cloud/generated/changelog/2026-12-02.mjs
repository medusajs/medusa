/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-02",
  title: "Storefront settings with Smart Placement",
  summary: "Storefront settings get their own environment page, where you toggle edge caching and the new Smart Placement setting.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796218866/Cloud%20Changelog/december-2-2026-993e34.png",
  content: `- An environment now has a **Storefront** page where you can manage its storefront's settings. Each setting is a toggle that saves as soon as you change it. Refer to [Storefront Deployment on Cloud](/storefront#manage-storefront-settings) for more details.
- The **Edge Cache** toggle moved to the environment's **Storefront** page. Previously, it was on the environment's **Settings** page. Refer to [Storefront Deployment on Cloud](/storefront#manage-storefront-settings) for more details.
- A new **Smart Placement** toggle on the environment's **Storefront** page lets you enable or disable smart placement for the environment's storefront. Refer to [Storefront Deployment on Cloud](/storefront#manage-storefront-settings) for more details.`,
}
