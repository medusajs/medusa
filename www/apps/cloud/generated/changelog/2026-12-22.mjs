/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-22",
  title: "Agent environments and build cancellation",
  summary:
    "AI agents can build your store in agent environments, you can cancel running builds, and the domain form enforces plan limits.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797920721/Cloud%20Changelog/december-22-2026-971a54.png",
  content: `- AI agents connected to the Medusa MCP server, such as Claude, can now start agent environments: isolated copies of a project with their own database and search fork and a sandbox that runs the backend and storefront. The agent changes and previews your store there, then opens a pull request with the changes. Refer to [Agent Environments](https://docs.medusajs.com/cloud/ai-toolkit/agent-environments) for more details.
- The consent page and the **MCP and Connectors** settings now show that a connector can manage agent environments wherever your role allows, even with no deployed stores selected.
- A new **Set preview variables** page lets you enter the secret values that your agent requests for the project's preview settings, which new agent and preview environments start with.
- You can now cancel a running build from the **Cancel** option in the actions dropdown of the environment's deployments table, or from the **Cancel** button on the deployment's details page. Refer to [Deployments](/deployments#cancel-a-build) for more details.
- When you've reached your plan's custom domain limit and your plan doesn't allow additional domains as overage, the **Add domain** form now shows an alert and disables the **Continue** button. Previously, the form only showed an overage pricing alert for plans that allow additional domains. Refer to [Custom Domains](/environments/custom-domains#domain-plan-limit) for more details.`,
}
