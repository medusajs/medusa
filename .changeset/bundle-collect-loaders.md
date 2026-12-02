---
"@medusajs/medusa": patch
"@medusajs/bundler": patch
---

fix(medusa,bundler): load the application in a bundled build's collection pass with the loaders the CLI registers (ts-node, tsconfig-paths), so applications that depend on them at run time can be bundled
