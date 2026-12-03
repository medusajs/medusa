---
"@medusajs/bundler": patch
---

fix(bundler): load a bundled file that is required again while it loads instead of looking for it on disk, and warn when a Medusa package is installed more than once
