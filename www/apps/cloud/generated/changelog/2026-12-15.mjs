/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-15",
  title: "Images monitoring and agent variable setup",
  summary: "A new monitoring tab tracks storefront image performance, agents can request variable values through a setup page, and branch errors are clearer.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1797333929/Cloud%20Changelog/december-15-2026-9e6fa4.png",
  content: `- The environment's **Monitoring** section has a new **Images** tab that shows your storefront's image requests, cache rate, transformations, image sizes, time to first byte, and most-used transformation options. Refer to [Images Monitoring](/monitoring/images) for more details.
- When an AI agent sets up a project for you, it can now send you a link to a setup page where you enter the values of the environment variables the project needs, instead of sharing them with the agent. Refer to [Set Environment Variables Requested by an Agent](/environments/environment-variables#set-environment-variables-requested-by-an-agent) for more details.
- When the branch list fails to load while creating a project or environment, the branch selector now explains whether your GitHub account can't access the repository or isn't connected, with a link to connect it. Previously, the selector showed no results. Refer to [Long-Lived Environments](/environments/long-lived) for more details.`,
}
