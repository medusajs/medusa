/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-22",
  title: "Build cancellation",
  summary:
    "You can cancel running builds, and the domain form blocks domains over your plan's limit.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797920721/Cloud%20Changelog/december-22-2026-971a54.png",
  content: `- You can now cancel a running build from the **Cancel** option in the actions dropdown of the environment's deployments table, or from the **Cancel** button on the deployment's details page. Refer to [Deployments](/deployments#cancel-a-build) for more details.
- When you've reached your plan's custom domain limit and your plan doesn't allow additional domains as overage, the **Add domain** form now shows an alert and disables the **Continue** button. Previously, the form only showed an overage pricing alert for plans that allow additional domains. Refer to [Custom Domains](/environments/custom-domains#domain-plan-limit) for more details.`,
}
