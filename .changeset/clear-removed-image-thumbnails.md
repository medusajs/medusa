---
"@medusajs/core-flows": patch
---

fix(core-flows): clear product and variant thumbnails when their image is removed from the product

Updating a product's `images` without setting `thumbnail` now sets the product's and its variants' thumbnails to `null` when they point at a removed image, instead of keeping the stale URL.
