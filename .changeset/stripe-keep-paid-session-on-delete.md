---
"@medusajs/payment-stripe": patch
"@medusajs/utils": patch
"@medusajs/core-flows": patch
---

fix(payment-stripe,core-flows): don't delete a payment session whose PaymentIntent succeeded but wasn't refunded, so replacing a session while the succeeded webhook is in flight no longer loses the payment
