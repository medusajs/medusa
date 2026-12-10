---
"@medusajs/types": patch
"@medusajs/payment": patch
"@medusajs/payment-stripe": patch
---

fix(types,payment,payment-stripe): pass the payment session id in the provider context on authorize, and let Stripe find a payment intent by it when the session is missing the intent id
