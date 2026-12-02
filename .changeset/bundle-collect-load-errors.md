---
"@medusajs/medusa": patch
"@medusajs/bundler": patch
---

fix(medusa,bundler): don't fail a bundled build when a route, middleware, subscriber or workflow file throws while loading; warn and load the file at boot instead
