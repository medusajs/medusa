---
"@medusajs/workflow-engine": patch
"@medusajs/workflows": patch
---

fix(workflow-engine): treat an interrupted step as a failed attempt, run again only while it has retries left

A step still running when its instance crashes, or when a graceful shutdown hands its run over after `shutdownGraceMs`, now runs again only if it has `maxRetries` left; otherwise the run fails and compensates. A step that runs a child workflow keeps waiting on that child. Give retries to long steps that are safe to repeat, or raise `shutdownGraceMs`, so rolling deploys don't fail them.
