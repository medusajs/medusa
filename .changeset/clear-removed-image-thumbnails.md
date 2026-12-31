---
"@medusajs/product": patch
"@medusajs/core-flows": patch
"@medusajs/types": patch
---

fix(product,core-flows,types): clear product and variant thumbnails when their image is removed from the product

Updating a product's `images` without setting `thumbnail` now sets the product's and its variants' thumbnails to `null` when they point at a removed image, instead of keeping the stale URL. If the update is rolled back, the images and thumbnails are restored, including in batch updates. `FilterableProductVariantProps` now accepts `thumbnail`.
