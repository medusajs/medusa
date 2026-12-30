/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-30",
  title: "Permission-aware projects list",
  summary: "The projects list hides project creation and environment details from members whose role doesn't allow them.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1798641297/Cloud%20Changelog/december-30-2026-744408.png",
  content: `- The **Create Project** button no longer appears in the projects list for members whose role doesn't allow creating projects. Previously, the button was shown but disabled. Refer to [Create Projects](/projects#create-a-project) for more details.
- When an organization has no projects and your role doesn't allow creating them, the projects list now shows a "no results" message instead of the project creation flow. Refer to [Create Projects](/projects#create-a-project) for more details.
- Members whose role can't view environments now see a simplified project card in the projects list, showing only the project's name and a link to its GitHub repository. Environment health, domains, and other environment details are only shown to members who can view environments. Refer to [Create Projects](/projects#open-project-dashboard) for more details.`,
}
