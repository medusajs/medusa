---
"@medusajs/bundler": patch
---

feat(bundler): write V8's code cache for the bundle at build time and load the bundle with it, so a bundled app doesn't hold on to the memory of parsing the whole file at boot
