---
"@medusajs/medusa": patch
---

fix(medusa): make backend HMR reload the routes, workflows, subscribers, jobs and modules that import a changed helper file, and restart when nothing it reloads imports it
