/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-03",
  title: "Redis connection strings and domain overage alerts",
  summary: "Environments get a Redis page with read and write connection strings, and adding a custom domain over your plan's allowance shows its price.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796311622/Cloud%20Changelog/december-3-2026-2105cb.png",
  content: `- A new **Redis** page under an environment's **Storage** section lets you enable read and write access to the environment's managed Redis, reveal its connection strings, and rotate their credentials. Only the organization owner can change write access. For environments that use in-memory storage, the page links to the settings where you can change the storage type. Previously, Medusa didn't expose the Redis connection details. Refer to [Redis](/redis#connect-to-an-environments-redis) for more details.
- When adding a custom domain would exceed the storefront or backend domains included in your plan, the **Add domain** form shows an overage alert with the price per additional domain. Adding the \`www.\` variant of an existing storefront domain doesn't show the alert, and the **Continue** button stays disabled until the plan's allowance loads. Refer to [Environment Custom Domains](/environments/custom-domains#domain-overage-charges) for more details.`,
}
