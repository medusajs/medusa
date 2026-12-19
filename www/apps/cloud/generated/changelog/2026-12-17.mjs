/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-17",
  title: "Firewall rules and CDN cache query parameters",
  summary: "Environments get custom firewall rules, the CDN cache can ignore query parameters, and Security Analytics opens filtered to the current environment.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797515848/Cloud%20Changelog/december-17-2026-75fa4d.png",
  content: `- Environments now have a **Firewall** page where you can create rules that block or allow requests based on conditions such as IP address, country, headers, cookies, or path. Rules are evaluated in order, and you can drag them to change their priority. Firewall rules are available on select plans and may not be enabled for all organizations yet. Refer to [Firewall Rules](/security/firewall) for more details.
- When CDN caching is on, the environment's **Storefront** page now has an **Ignored query parameters** field to set query parameters that the CDN ignores when matching cached responses. Refer to [Storefront Settings](/storefront/settings#ignore-query-parameters-in-the-cdn-cache) for more details.
- The Security Analytics page now pre-selects the environment filter when you open it from an environment. Previously, the filter always started empty. Refer to [Security Analytics](/security/analytics#filter-requests) for more details.`,
}
