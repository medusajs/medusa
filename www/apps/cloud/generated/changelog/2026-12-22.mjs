/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-22",
  title: "Build cancellation and usage visibility",
  summary:
    "You can cancel running builds, the domain form blocks domains over your plan's limit, and billing and usage pages hide costs for unbilled organizations.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797920721/Cloud%20Changelog/december-22-2026-971a54.png",
  content: `- You can now cancel a running build from the **Cancel** option in the actions dropdown of the environment's deployments table, or from the **Cancel** button on the deployment's details page. Refer to [Deployments](/deployments#cancel-a-build) for more details.
- When you've reached your plan's custom domain limit and your plan doesn't allow additional domains as overage, the **Add domain** form now shows an alert and disables the **Continue** button. Previously, the form only showed an overage pricing alert for plans that allow additional domains. Refer to [Custom Domains](/environments/custom-domains#domain-plan-limit) for more details.
- The upcoming payment and subscription details in the billing settings now only show usage details and the **View Usage Breakdown** link for organizations on a paid plan that charges for resource usage. Refer to [Billing](/billing#view-billing-history-and-invoices) for more details.
- The **Usage** page now hides the charges chart, the **Flex** and **Charge** columns, the cost and forecast footer row, and the allowance and charge details in chart tooltips for organizations that aren't billed for their usage. Refer to [Usage](/usage#usage-settings-without-billed-usage) for more details.`,
}
