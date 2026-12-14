<p align="center">
  <a href="https://www.medusajs.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://user-images.githubusercontent.com/59018053/229103275-b5e482bb-4601-46e6-8142-244f531cebdb.svg">
    <source media="(prefers-color-scheme: light)" srcset="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    <img alt="Medusa logo" src="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    </picture>
  </a>
</p>
<h1 align="center">
  @medusajs/oidc
</h1>

<h4 align="center">
  <a href="https://docs.medusajs.com">Documentation</a> |
  <a href="https://www.medusajs.com">Website</a>
</h4>

<p align="center">
  Building blocks for digital commerce
</p>
<p align="center">
  <a href="https://github.com/medusajs/medusa/blob/develop/LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Medusa is released under the MIT license." />
  </a>
  <a href="https://github.com/medusajs/medusa/blob/develop/CONTRIBUTING.md">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat" alt="PRs welcome!" />
  </a>
  <a href="https://discord.gg/xpCwq3Kfn8">
    <img src="https://img.shields.io/badge/chat-on%20discord-7289DA.svg" alt="Discord Chat" />
  </a>
  <a href="https://twitter.com/intent/follow?screen_name=medusajs">
    <img src="https://img.shields.io/twitter/follow/medusajs.svg?label=Follow%20@medusajs" alt="Follow @medusajs" />
  </a>
</p>

Medusa OIDC tokens for Medusa Cloud's services, used by Medusa's own Cloud providers in Medusa Cloud and in local development.

## At a glance

| | |
| --- | --- |
| Package | `@medusajs/oidc` |
| Type | Core library |
| Import from | `@medusajs/oidc` |

## Overview

Gets Medusa OIDC tokens. A token names the environment it was issued to and works for every Medusa Cloud service the environment has on. Services trust it in place of a long-lived key.

## Usage

```ts
import { getMedusaOidcToken } from "@medusajs/oidc"

const token = await getMedusaOidcToken()
await fetch("https://search.example.com/...", {
  headers: { Authorization: `Bearer ${token}` },
})
```

Call `getMedusaOidcToken` before every request rather than keeping the token. In Medusa Cloud, it reads the file in `MEDUSA_OIDC_TOKEN_FILE`, which Medusa Cloud keeps fresh. Locally, it returns `MEDUSA_OIDC_TOKEN`, and when that is missing or expired it asks the Medusa Cloud CLI for a new one (`mcloud agent-env token`). Run `mcloud link` and `mcloud agent-env create` in the project first, and `mcloud agent-env token` to save a token in `.env`.

## Resources

- [Medusa Cloud](https://docs.medusajs.com/cloud)
