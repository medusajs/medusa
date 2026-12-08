/** @type {import("../../utils/changelog").ChangelogEntry} */
export default {
  date: "2026-12-08",
  title: "Invoice numbers and credit note downloads",
  summary: "The organization's payments table shows each payment's invoice number and lets you download credit notes for payments that have one.",
  image: "https://res.cloudinary.com/dza7lstvk/image/upload/v1796728847/Cloud%20Changelog/december-8-2026-780ecc.png",
  content: `- The payments table in the organization's billing settings now has an **Invoice** column that shows each payment's invoice number, or a dash if the payment has no invoice number. Refer to [Billing](/billing#view-billing-history-and-invoices) for more details.
- You can now download a payment's credit note from the actions menu of its row in the payments table. The **Download Credit Notes** option only appears for payments that have a credit note. Refer to [Billing](/billing#download-credit-notes) for more details.`,
}
