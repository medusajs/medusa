/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-11-30",
  title: "Leaked password detection",
  summary: "Sign-in flows warn about leaked passwords, and payment settings show where to manage payment methods.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796048415/Cloud%20Changelog/november-30-2026-42c4c8.png",
  content: `- When you sign up or reset your password with a password found in known data breaches, a dialog asks you to confirm it or choose a different one. After you log in with a leaked password, Medusa offers to send you a password reset email. Refer to [Manage User Account](/user#leaked-password-detection) for more details.
- Setting a new password now fails if it's the same as your current password. Refer to [Manage User Account](/user#leaked-password-detection) for more details.
- For Stripe accounts you connected, the **Payments** > **Payment methods** and **Reports** pages now show an **Open in Stripe** button that opens the account's payment methods settings in Stripe. Refer to [Payment Accounts](/payments/accounts#manage-payment-methods) for more details.
- An environment's **Payments** page shows the **Payment Methods** tab only for test accounts. Live accounts show only the **Payments** tab. Refer to [Set up Medusa Payments in Environments](/payments/environments#manage-test-payment-methods) for more details.
- The **Set up Medusa Payments** option is now disabled when Medusa Payments isn't available in your organization's billing country. Refer to [Medusa Payments Account](/payments/accounts/medusa-payments#set-up-medusa-payments) for more details.
- When an application requests full access on the OAuth consent page, the page describes the broader access and doesn't ask you to select environments.`,
}
