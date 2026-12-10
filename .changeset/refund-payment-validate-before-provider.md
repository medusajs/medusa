---
"@medusajs/core-flows": patch
---

fix(core-flows): create the order credit line before refunding at the payment provider in `refundPaymentWorkflow`, so a refund that can't get its credit line (canceled order or active order change) is rejected before funds move, and a failed provider refund rolls the credit line back. The workflow now holds the order's lock while it runs
