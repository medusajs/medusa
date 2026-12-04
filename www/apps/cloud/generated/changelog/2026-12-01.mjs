/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-01",
  title: "Secret environment variables stay hidden",
  summary: "The dashboard no longer reveals or exports secret environment variable values, and warns before unmarking a secret clears its value.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796117754/Cloud%20Changelog/december-1-2026-79d58d.png",
  content: `- The dashboard no longer reveals the values of secret environment variables. The eye icon only shows for variables whose values are already visible. Previously, clicking the eye icon next to a secret variable fetched and displayed its value. Refer to [Manage Environment Variables](/environments/environment-variables#add-environment-variables-on-cloud) for more details.
- Exporting environment variables with **Export Env** now writes secret variables with empty values. Previously, the export asked to reveal secret values and included them in the file. Refer to [Manage Environment Variables](/environments/environment-variables#export-environment-variables-on-cloud) for more details.
- When you edit a secret environment variable and turn off its secret setting without entering a new value, the form now shows a warning that saving clears the variable's current value. Refer to [Manage Environment Variables](/environments/environment-variables#edit-environment-variables-on-cloud) for more details.`,
}
