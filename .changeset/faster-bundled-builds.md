---
"@medusajs/bundler": patch
---

chore(bundler): make bundled builds faster by resolving most imports without a round trip through esbuild and tracing files while esbuild bundles
