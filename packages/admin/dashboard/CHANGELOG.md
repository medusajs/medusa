# @medusajs/dashboard

## 2.25.10

### Patch Changes

- [#18496](https://github.com/medusajs/medusa/pull/18496) [`15f04e7`](https://github.com/medusajs/medusa/commit/15f04e74b17149bd7dd6eaaa5918def52d85d74b) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): add a Files page for stored assets and pick existing ones as product images

- [#18495](https://github.com/medusajs/medusa/pull/18495) [`2a38897`](https://github.com/medusajs/medusa/commit/2a38897b068095d76dce25d82a8a13606711f06e) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): offer to delete files left unused after removing product images

- Updated dependencies [[`7c1390a`](https://github.com/medusajs/medusa/commit/7c1390a78004b5ef92bd86bbceac41692bd2d809), [`d39de74`](https://github.com/medusajs/medusa/commit/d39de749fccb602e51cef4d650af139c3bbd6c48)]:
  - @medusajs/js-sdk@2.25.10
  - @medusajs/ui@4.3.17
  - @medusajs/admin-shared@2.25.10
  - @medusajs/icons@2.25.10

## 2.25.9

### Patch Changes

- [#18698](https://github.com/medusajs/medusa/pull/18698) [`d513aeb`](https://github.com/medusajs/medusa/commit/d513aeb575d81289cfdcbb1f8d72f9b5b3140eb1) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): validate stock of all items when allocating an order

- Updated dependencies []:
  - @medusajs/js-sdk@2.25.9
  - @medusajs/admin-shared@2.25.9
  - @medusajs/icons@2.25.9
  - @medusajs/ui@4.3.16

## 2.25.8

### Patch Changes

- [#17225](https://github.com/medusajs/medusa/pull/17225) [`eebb5bb`](https://github.com/medusajs/medusa/commit/eebb5bb28b2c5df885a0847fe177efc41107594f) Thanks [@luxapan](https://github.com/luxapan)! - fix(admin): distinguish fulfillment and shipment and use consistent payment terminology in the Croatian translation

- [#18654](https://github.com/medusajs/medusa/pull/18654) [`850b5a4`](https://github.com/medusajs/medusa/commit/850b5a455b4c9ab161f8ca7d40812d262b80ec6b) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(medusa,types,js-sdk,dashboard): add a route to list a variant's images

- Updated dependencies [[`850b5a4`](https://github.com/medusajs/medusa/commit/850b5a455b4c9ab161f8ca7d40812d262b80ec6b)]:
  - @medusajs/js-sdk@2.25.8
  - @medusajs/admin-shared@2.25.8
  - @medusajs/icons@2.25.8
  - @medusajs/ui@4.3.15

## 2.25.7

### Patch Changes

- [#18625](https://github.com/medusajs/medusa/pull/18625) [`c6bcf8c`](https://github.com/medusajs/medusa/commit/c6bcf8c2fe132e44e9dbe807e69e19f5361fca11) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): send an idempotency key with refunds so that retrying doesn't refund twice

- [#18624](https://github.com/medusajs/medusa/pull/18624) [`10f3844`](https://github.com/medusajs/medusa/commit/10f3844f0086cc24b40e4402827d2baf15b07c1a) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - chore(dashboard): update motion to 15.0.3

- [#18565](https://github.com/medusajs/medusa/pull/18565) [`78a5055`](https://github.com/medusajs/medusa/commit/78a50558a35cfa1bbb05323da76057a3a81ae795) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(types,rbac,link-modules,dashboard): govern carts and account holders with RBAC

- [#18546](https://github.com/medusajs/medusa/pull/18546) [`0ffc7a5`](https://github.com/medusajs/medusa/commit/0ffc7a592fd2d63f38f2b6b4678fb586bcb8fe9e) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(framework,dashboard): reject filters on relations the actor's role can't read

- [#18558](https://github.com/medusajs/medusa/pull/18558) [`417bb9d`](https://github.com/medusajs/medusa/commit/417bb9d89b0abb0e440202b5f492d04258fc33a1) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard,draft-order,loyalty-plugin): translate the admin UI of the draft order and loyalty plugins, and export country helpers from the dashboard

- Updated dependencies []:
  - @medusajs/js-sdk@2.25.7
  - @medusajs/admin-shared@2.25.7
  - @medusajs/icons@2.25.7
  - @medusajs/ui@4.3.14

## 2.25.6

### Patch Changes

- Updated dependencies []:
  - @medusajs/js-sdk@2.25.6
  - @medusajs/admin-shared@2.25.6
  - @medusajs/icons@2.25.6
  - @medusajs/ui@4.3.13

## 2.25.5

### Patch Changes

- [#18547](https://github.com/medusajs/medusa/pull/18547) [`b92e5a6`](https://github.com/medusajs/medusa/commit/b92e5a6c1e35b091cf663d53bea63500c5761744) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(core-flows,dashboard): handle shipping options without a price in order flows

- [#18539](https://github.com/medusajs/medusa/pull/18539) [`eedbb55`](https://github.com/medusajs/medusa/commit/eedbb5545edb8f321c649e4ae2f3012d473555de) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,medusa,core-flows,js-sdk,types,dashboard,admin-shared): add a `deliveredRetentionMinutes` option that keeps delivered events for a number of minutes, a `deleteOnDelivery` emit option, and a list of delivered events in the admin

- Updated dependencies [[`eedbb55`](https://github.com/medusajs/medusa/commit/eedbb5545edb8f321c649e4ae2f3012d473555de)]:
  - @medusajs/js-sdk@2.25.5
  - @medusajs/admin-shared@2.25.5
  - @medusajs/icons@2.25.5
  - @medusajs/ui@4.3.12

## 2.25.4

### Patch Changes

- [#18513](https://github.com/medusajs/medusa/pull/18513) [`9a243f0`](https://github.com/medusajs/medusa/commit/9a243f00b722849d30b852628e74b20a52db9506) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): read amount decimal separators from the admin language

- [#18510](https://github.com/medusajs/medusa/pull/18510) [`fe3f6c0`](https://github.com/medusajs/medusa/commit/fe3f6c02851df71a5ce14d83ba7d5dea755582d0) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show an error toast when deleting a variant or inventory item fails

- [#18476](https://github.com/medusajs/medusa/pull/18476) [`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,medusa,core-flows,js-sdk,types,utils,framework,rbac,dashboard,admin-shared): add an Events page to the admin to view, retry and discard failed events, and to see the queue and subscribers

- [#18511](https://github.com/medusajs/medusa/pull/18511) [`d75885d`](https://github.com/medusajs/medusa/commit/d75885d65c2893703a874af8c8ca71c33244042c) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(ui,dashboard): add translations for hardcoded admin strings and UI accessible labels

- Updated dependencies [[`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3), [`d75885d`](https://github.com/medusajs/medusa/commit/d75885d65c2893703a874af8c8ca71c33244042c)]:
  - @medusajs/js-sdk@2.25.4
  - @medusajs/admin-shared@2.25.4
  - @medusajs/ui@4.3.11
  - @medusajs/icons@2.25.4

## 2.25.3

### Patch Changes

- [#16831](https://github.com/medusajs/medusa/pull/16831) [`33ca9c4`](https://github.com/medusajs/medusa/commit/33ca9c417b793915d431f29bde82982892437473) Thanks [@KevinLaucn](https://github.com/KevinLaucn)! - fix(dashboard): refine Simplified Chinese translations

- [#18502](https://github.com/medusajs/medusa/pull/18502) [`d35923a`](https://github.com/medusajs/medusa/commit/d35923a6a192db0824861d9986c98db07ec473ab) Thanks [@sradevski](https://github.com/sradevski)! - feat(dashboard,medusa,js-sdk,workflows,workflow-engine,types): cancel and rerun workflow executions, complete or fail waiting steps, and retry failed reverts from the admin

- [#18478](https://github.com/medusajs/medusa/pull/18478) [`33ec534`](https://github.com/medusajs/medusa/commit/33ec5343e880713253d9b919df6e493445f9af28) Thanks [@sradevski](https://github.com/sradevski)! - feat(dashboard,medusa,js-sdk,workflows,types): redesign the workflow pages for the v2 workflow engine, with step timings, errors and results

- Updated dependencies [[`d35923a`](https://github.com/medusajs/medusa/commit/d35923a6a192db0824861d9986c98db07ec473ab), [`33ec534`](https://github.com/medusajs/medusa/commit/33ec5343e880713253d9b919df6e493445f9af28)]:
  - @medusajs/js-sdk@2.25.3
  - @medusajs/admin-shared@2.25.3
  - @medusajs/icons@2.25.3
  - @medusajs/ui@4.3.10

## 2.25.2

### Patch Changes

- [#18477](https://github.com/medusajs/medusa/pull/18477) [`4906b3e`](https://github.com/medusajs/medusa/commit/4906b3ecbc0a7ae7a6d652b3de557ace4597f4ee) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(core-flows,medusa,dashboard): only authorize payment sessions of the order in the URL

- [#17229](https://github.com/medusajs/medusa/pull/17229) [`5bde1e5`](https://github.com/medusajs/medusa/commit/5bde1e5a531f9928140d423f965378fd3ab3d6b1) Thanks [@RAmPAtel007](https://github.com/RAmPAtel007)! - fix(dashboard): correct reversed date sorting labels in the admin

- [#18474](https://github.com/medusajs/medusa/pull/18474) [`892d53f`](https://github.com/medusajs/medusa/commit/892d53fab481154a34900d2c289a8654e6ce07b9) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(medusa,dashboard): require fulfillment_set:update to add a service zone to a fulfillment set

- Updated dependencies [[`22faccd`](https://github.com/medusajs/medusa/commit/22faccdf2feafb8b7d7a84fdc41019dc51fec174)]:
  - @medusajs/js-sdk@2.25.2
  - @medusajs/admin-shared@2.25.2
  - @medusajs/icons@2.25.2
  - @medusajs/ui@4.3.9

## 2.25.1

### Patch Changes

- [#18432](https://github.com/medusajs/medusa/pull/18432) [`69399f0`](https://github.com/medusajs/medusa/commit/69399f04a968fd7af922efba33852354a1a746c1) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): don't open a new empty return when cancelling the return form

- [#18429](https://github.com/medusajs/medusa/pull/18429) [`b57cacb`](https://github.com/medusajs/medusa/commit/b57cacbc41058497a0dfc57405436cd2885f7adc) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): don't warn of missing inventory levels for claim and exchange items

- [#18427](https://github.com/medusajs/medusa/pull/18427) [`3437745`](https://github.com/medusajs/medusa/commit/3437745fdb71225424b527a28fbbd26c446727a0) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show an error toast when saving prices or promotions fails

- [#18431](https://github.com/medusajs/medusa/pull/18431) [`9167d7f`](https://github.com/medusajs/medusa/commit/9167d7fceaf8357d79469d88428cf86712316f93) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): swap the channel counts in the Turkish sales channels availability text

- [#18445](https://github.com/medusajs/medusa/pull/18445) [`258c174`](https://github.com/medusajs/medusa/commit/258c1741850c2f575fd9ea393ef5569f9a5fa2cb) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(medusa,dashboard): require capture:create to mark a payment collection as paid

- [#18428](https://github.com/medusajs/medusa/pull/18428) [`5d55b16`](https://github.com/medusajs/medusa/commit/5d55b1628292412af05a29a5bebfdc03b08d0606) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): read promotion amounts with the admin language's decimal sign

- [#18430](https://github.com/medusajs/medusa/pull/18430) [`399e36e`](https://github.com/medusajs/medusa/commit/399e36eefa175ebcd3402858eb9c8db7f57027d1) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): count only returned units in the estimated difference of RMA forms

- [#18433](https://github.com/medusajs/medusa/pull/18433) [`f631728`](https://github.com/medusajs/medusa/commit/f63172847dd66226c181886caaa7681f9fa71817) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): render list page child routes like create forms only once

- Updated dependencies []:
  - @medusajs/js-sdk@2.25.1
  - @medusajs/admin-shared@2.25.1
  - @medusajs/icons@2.25.1
  - @medusajs/ui@4.3.8

## 2.25.0

### Patch Changes

- [#18333](https://github.com/medusajs/medusa/pull/18333) [`3a47f58`](https://github.com/medusajs/medusa/commit/3a47f580703e8d11204325a4c525f9aad8884e92) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard): show country names in the admin's selected language

- Updated dependencies [[`810fbe7`](https://github.com/medusajs/medusa/commit/810fbe789425bfd2f78d80b7d0f23a890768a79c)]:
  - @medusajs/js-sdk@2.25.0
  - @medusajs/admin-shared@2.25.0
  - @medusajs/icons@2.25.0
  - @medusajs/ui@4.3.7

## 2.24.3

### Patch Changes

- [#18341](https://github.com/medusajs/medusa/pull/18341) [`5bd43c0`](https://github.com/medusajs/medusa/commit/5bd43c010933533d0c49783281b0d27c6e48767a) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show region prices in the variant Prices card

- Updated dependencies [[`9a7947c`](https://github.com/medusajs/medusa/commit/9a7947c8800315cf7fa6ca253fa36bd74da189a9)]:
  - @medusajs/js-sdk@2.24.3
  - @medusajs/admin-shared@2.24.3
  - @medusajs/icons@2.24.3
  - @medusajs/ui@4.3.6

## 2.24.2

### Patch Changes

- [#17196](https://github.com/medusajs/medusa/pull/17196) [`4e36253`](https://github.com/medusajs/medusa/commit/4e362538d6c01a905484fe031295bcbac6c682ed) Thanks [@soroush2025](https://github.com/soroush2025)! - chore(dashboard): point the currency generator at src/lib/data/currencies.ts

  `yarn generate:static` wrote to `src/lib/currencies.ts`, a path that no
  longer exists, so running it produced an orphan file instead of refreshing
  the generated `src/lib/data/currencies.ts`. The script and the prettier
  target now use the live path. The script's import also pointed at a removed
  module (`@medusajs/medusa/dist/utils/currencies.js`) and now reads
  `defaultCurrencies` from `@medusajs/utils`. Regenerating also picks up the
  core Turkish Lira native symbol (`TRY` `symbol_native` "TL" -> "₺") that
  the dashboard copy had missed.

- [#18126](https://github.com/medusajs/medusa/pull/18126) [`573a910`](https://github.com/medusajs/medusa/commit/573a910a43146e0991a9cbbb666cd97c41db3377) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): reorder a product's options and the values of its exclusive options when creating a product and when managing its options

- [#17367](https://github.com/medusajs/medusa/pull/17367) [`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2) Thanks [@sradevski](https://github.com/sradevski)! - feat: keep the in-memory and Redis workflow engine modules as the default, and run workflows on the workflows module behind the `workflow_engine_v2` feature flag

- [#17367](https://github.com/medusajs/medusa/pull/17367) [`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2) Thanks [@sradevski](https://github.com/sradevski)! - feat: add a new workflow engine and the Postgres-backed workflows module that runs it, replacing the in-memory and Redis workflow engine modules

  - `@medusajs/workflow-engine`: the runtime, with Postgres and in-memory stores, timers, schedules, crash recovery, an outbox for grouped events, and a Redis notifier. The engine has its own small database pool for checkpoints and heartbeats, and one elected instance runs retention and recovery.
  - `@medusajs/workflows`: the Workflow Engine Module on that runtime. The dashboard shows executions from the engine's step graph.
  - `@medusajs/workflows-sdk`: workflows are compiled for the new engine, the module's run method is typed from the workflow, and running workflows directly is deprecated. `MedusaWorkflow` and the `@medusajs/framework/orchestration` entry point are removed.
  - `@medusajs/utils`, `@medusajs/modules-sdk`: `defineConfig` replaces the in-memory and Redis workflow engine modules with the workflows module, and loading a removed workflow engine module fails.
  - `@medusajs/test-utils`: module service methods are bound in the module test runner proxy, so services with private class members work in tests.
  - `@medusajs/eslint-plugin`: `import-from-framework-not-internal` no longer rewrites `@medusajs/orchestration` imports.

- Updated dependencies [[`9b0b933`](https://github.com/medusajs/medusa/commit/9b0b933d7b0d62c7e36da6b2ba32f557549e3db3)]:
  - @medusajs/ui@4.3.5
  - @medusajs/js-sdk@2.24.2
  - @medusajs/admin-shared@2.24.2
  - @medusajs/icons@2.24.2

## 2.24.1

### Patch Changes

- [#18256](https://github.com/medusajs/medusa/pull/18256) [`b2e8f71`](https://github.com/medusajs/medusa/commit/b2e8f71b3ca8d180151a89de31608a46bed60d94) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard,draft-order,loyalty-plugin): translate the optional field marker in admin forms

- [#18288](https://github.com/medusajs/medusa/pull/18288) [`4d102a5`](https://github.com/medusajs/medusa/commit/4d102a59889a0dfd7f4655084556abd17b809318) Thanks [@srindom](https://github.com/srindom)! - fix(dashboard): Show recovery guidance when a blocked password request returns no error message during login, invite acceptance or password reset.

- [#18291](https://github.com/medusajs/medusa/pull/18291) [`5596b91`](https://github.com/medusajs/medusa/commit/5596b91cfcc03067527254b74cf329f21df03bb6) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): don't redirect back to login after signing in once the session expired

- [#18251](https://github.com/medusajs/medusa/pull/18251) [`f6afc07`](https://github.com/medusajs/medusa/commit/f6afc07ffdd649c21872885d79e6aaab0426f962) Thanks [@lazerg](https://github.com/lazerg)! - fix(dashboard): refresh the inventory item locations table after stock level changes

- [#18255](https://github.com/medusajs/medusa/pull/18255) [`8938d13`](https://github.com/medusajs/medusa/commit/8938d1360d824c3f8046ed963008c4d02c65e0d8) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): label the order summary's original total with its own key

- [#18108](https://github.com/medusajs/medusa/pull/18108) [`35e9398`](https://github.com/medusajs/medusa/commit/35e9398ea988ae62ef975ecda702ff4bbf6fae92) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): save price list quantity tiers as min_quantity and max_quantity

- [#18265](https://github.com/medusajs/medusa/pull/18265) [`4119e17`](https://github.com/medusajs/medusa/commit/4119e17acabf007a406903eb63fafa74e3cc107e) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): don't create a product when its media upload fails

- [#18257](https://github.com/medusajs/medusa/pull/18257) [`f51cf6b`](https://github.com/medusajs/medusa/commit/f51cf6b445cfdeedd5a790c75a07598e014e0b5d) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show claim and exchange item counts under the right label in the order timeline

- Updated dependencies []:
  - @medusajs/js-sdk@2.24.1
  - @medusajs/admin-shared@2.24.1
  - @medusajs/icons@2.24.1
  - @medusajs/ui@4.3.4

## 2.24.0

### Patch Changes

- [#18154](https://github.com/medusajs/medusa/pull/18154) [`d7e9fa7`](https://github.com/medusajs/medusa/commit/d7e9fa77c47a605d64ea405d15d26e21f8bfc0ab) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): drop the previous rows of a configurable table when its fields change

- [#18140](https://github.com/medusajs/medusa/pull/18140) [`9b066f5`](https://github.com/medusajs/medusa/commit/9b066f59838215250a4c586bce97b8f193cc8416) Thanks [@josipmatichr](https://github.com/josipmatichr)! - fix(draft-order,core-flows,medusa,types,dashboard): filter order shipping options by stock location, shipping profile, and `is_return` in the API.

- [#18030](https://github.com/medusajs/medusa/pull/18030) [`db8de99`](https://github.com/medusajs/medusa/commit/db8de990b6870aa0b3b1dec081cfe44fe9b6002b) Thanks [@peterlgh7](https://github.com/peterlgh7)! - fix(medusa,auth,types,js-sdk,dashboard): harden MFA against old tokens, attempt-limit resets and code reuse. Token refresh and session creation read the MFA state from the database, an MFA challenge only accepts the token of the login that created it and rejects one issued before a password update before checking its code, failed code checks are counted per auth identity, a TOTP code is accepted only once, and replacing recovery codes requires a current MFA code (the first set is returned when a factor is enabled)

- [#18213](https://github.com/medusajs/medusa/pull/18213) [`6201e53`](https://github.com/medusajs/medusa/commit/6201e53cc40357448b8fa01607db95a3866834d5) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): apply the order list filters to order exports with view configurations

- [#18185](https://github.com/medusajs/medusa/pull/18185) [`73fdf6e`](https://github.com/medusajs/medusa/commit/73fdf6ed20b0b7163ba6d5c841f02115ba4e3b65) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(promotion,types,medusa,dashboard): add `line_item_min_quantity` to promotion application methods, so a standard promotion targeting items applies to a line item only once that line item's own quantity reaches the threshold

- [#18206](https://github.com/medusajs/medusa/pull/18206) [`b574d77`](https://github.com/medusajs/medusa/commit/b574d7764ecb390eb2e9f686ffeaea09b522281d) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(search,types,dashboard): show when each search index was last synced

- Updated dependencies [[`992c07b`](https://github.com/medusajs/medusa/commit/992c07b48d53d5292c92caa51db739c7e7b5238d), [`578f13b`](https://github.com/medusajs/medusa/commit/578f13b44aeea7cbe9bd3df07d5f292ffb38192c), [`b71c0ca`](https://github.com/medusajs/medusa/commit/b71c0ca5d53a1c8a1568f24843571dd0b413d9a5), [`db8de99`](https://github.com/medusajs/medusa/commit/db8de990b6870aa0b3b1dec081cfe44fe9b6002b)]:
  - @medusajs/ui@4.3.3
  - @medusajs/js-sdk@2.24.0
  - @medusajs/admin-shared@2.24.0
  - @medusajs/icons@2.24.0

## 2.23.2

### Patch Changes

- [#18081](https://github.com/medusajs/medusa/pull/18081) [`95fa0db`](https://github.com/medusajs/medusa/commit/95fa0dbd69a35d187af991cca157c360752074ff) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): don't fetch configurable table data until its columns have loaded

- [#18057](https://github.com/medusajs/medusa/pull/18057) [`897f89c`](https://github.com/medusajs/medusa/commit/897f89cf688cb3041a298c88df6ac8161ce86a27) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): give icon-only buttons accessible names and fix German pager

- [#18071](https://github.com/medusajs/medusa/pull/18071) [`f76bece`](https://github.com/medusajs/medusa/commit/f76becedef4349f3e136a7c21a528e430f83818e) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): ignore invalid keys when parsing table query params

- [#18080](https://github.com/medusajs/medusa/pull/18080) [`fb5354d`](https://github.com/medusajs/medusa/commit/fb5354d050313c514f86ad4909cda02fabf7781d) Thanks [@medusa-agents](https://github.com/apps/medusa-agents)! - feat(dashboard): ask users without a role assignment to request one from an administrator on the no-permissions page

- [#18083](https://github.com/medusajs/medusa/pull/18083) [`0534d31`](https://github.com/medusajs/medusa/commit/0534d31b74b225a0c8267dd0355a8490d22eca57) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): wrap long unbroken words in the order customer section addresses

- Updated dependencies [[`a55de46`](https://github.com/medusajs/medusa/commit/a55de464e0a7787ccac9de7bdea0563637f03bb8)]:
  - @medusajs/ui@4.3.2
  - @medusajs/js-sdk@2.23.2
  - @medusajs/admin-shared@2.23.2
  - @medusajs/icons@2.23.2

## 2.23.1

### Patch Changes

- [#17990](https://github.com/medusajs/medusa/pull/17990) [`9ae9e32`](https://github.com/medusajs/medusa/commit/9ae9e32ca558d3a7985f2ec8f655ac182276a450) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore: license core packages under MIT only, limit the Enterprise license to the RBAC, OIDC, and Audit packages

- Updated dependencies [[`275ea48`](https://github.com/medusajs/medusa/commit/275ea482975fa042d5ff707ea9d166c6d8af4d63), [`9ae9e32`](https://github.com/medusajs/medusa/commit/9ae9e32ca558d3a7985f2ec8f655ac182276a450)]:
  - @medusajs/js-sdk@2.23.1
  - @medusajs/admin-shared@2.23.1
  - @medusajs/icons@2.23.1
  - @medusajs/ui@4.3.1

## 2.23.0

### Minor Changes

- [#17628](https://github.com/medusajs/medusa/pull/17628) [`b1911eb`](https://github.com/medusajs/medusa/commit/b1911ebf3aef01dfebe897133dd8c4a320d297a1) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard,ui,icons,medusa,draft-order,loyalty-plugin): update react to v19

- [#17672](https://github.com/medusajs/medusa/pull/17672) [`940553e`](https://github.com/medusajs/medusa/commit/940553ec2da5d6cb157c3380106e121b79b1a082) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(ui,dashboard,loyalty-plugin): update @tanstack/react-table to v9

- [#17568](https://github.com/medusajs/medusa/pull/17568) [`840b266`](https://github.com/medusajs/medusa/commit/840b266aaff7fa425a59a28fe154e7aef8409f50) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(deps): update pinned dependencies (fdir 6.5.0, http-errors 2.0.1, radix-ui 1.8.1, react-hook-form 7.92.0, react-router-dom 7.18.5, @tanstack/react-query 5.107.1, zod 4.6.7, i18next 27.1.1, react-i18next 18.0.1, i18next-browser-languagedetector 8.3.0), fix new data table filter popovers staying hidden with radix-ui 1.8.1, forward all mutation callback arguments in admin hooks, and translate loyalty plugin validation messages with the dashboard's i18n instance

- [#17632](https://github.com/medusajs/medusa/pull/17632) [`4f1baa0`](https://github.com/medusajs/medusa/commit/4f1baa07fb117a900400a61ebb2e7c6729717e04) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: update to Tailwind CSS 4. The admin and admin extensions now compile with Tailwind CSS 4

### Patch Changes

- [#17872](https://github.com/medusajs/medusa/pull/17872) [`a80733d`](https://github.com/medusajs/medusa/commit/a80733d0aa30dd1b15428b9c52c92eac4723f2b2) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(medusa,types,dashboard): guard admin-wide operations with dedicated RBAC policies instead of `*:*`, and require `search_index:read` to list search indexes

- [#17919](https://github.com/medusajs/medusa/pull/17919) [`f70d4c7`](https://github.com/medusajs/medusa/commit/f70d4c7bbdcccac69ebf0629fb00e11468f068c1) Thanks [@sradevski](https://github.com/sradevski)! - feat(dashboard): audit log pages

- [#17888](https://github.com/medusajs/medusa/pull/17888) [`63b9624`](https://github.com/medusajs/medusa/commit/63b9624a124001966a1b47c68e5dc7652d697de9) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): keep search focus on the inventory, reservation and location lists

- [#17859](https://github.com/medusajs/medusa/pull/17859) [`858968d`](https://github.com/medusajs/medusa/commit/858968de74908cccc17a44ecf318b4d605847b2c) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): keep list page and filters on back navigation with view configurations

- [#17896](https://github.com/medusajs/medusa/pull/17896) [`b012802`](https://github.com/medusajs/medusa/commit/b012802716924f04301d12ef49ca71c83c0e5daf) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): add missing boolean and property label translation keys

- Updated dependencies [[`f70d4c7`](https://github.com/medusajs/medusa/commit/f70d4c7bbdcccac69ebf0629fb00e11468f068c1), [`b1911eb`](https://github.com/medusajs/medusa/commit/b1911ebf3aef01dfebe897133dd8c4a320d297a1), [`940553e`](https://github.com/medusajs/medusa/commit/940553ec2da5d6cb157c3380106e121b79b1a082), [`840b266`](https://github.com/medusajs/medusa/commit/840b266aaff7fa425a59a28fe154e7aef8409f50), [`cc31b24`](https://github.com/medusajs/medusa/commit/cc31b247bce8640a634aadf7ece469cbda020c8c), [`19a7e08`](https://github.com/medusajs/medusa/commit/19a7e083dcb8727cfe3e1c0a1cfdfb4b86595d33)]:
  - @medusajs/admin-shared@2.23.0
  - @medusajs/ui@4.3.0
  - @medusajs/icons@2.23.0
  - @medusajs/js-sdk@2.23.0

## 2.22.7

### Patch Changes

- [#17795](https://github.com/medusajs/medusa/pull/17795) [`3d9104d`](https://github.com/medusajs/medusa/commit/3d9104d131aa56e2490d14e3ed804d93592305fa) Thanks [@sradevski](https://github.com/sradevski)! - feat(framework,medusa,types,js-sdk,audit): record admin, RBAC, and auth mutations as audit logs, add the `audit` middleware route setting, and add the `GET /admin/audit-logs` API routes

- [#17518](https://github.com/medusajs/medusa/pull/17518) [`b89101c`](https://github.com/medusajs/medusa/commit/b89101ca53b1ab106549df31e0c38a50e755aefc) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(cloud,utils,medusa,admin-shared,dashboard): add Medusa Cloud plugin that shows Cloud announcements in the admin, and a `sidebar.settings.before` injection zone

- [#17778](https://github.com/medusajs/medusa/pull/17778) [`33af8f3`](https://github.com/medusajs/medusa/commit/33af8f3b4b581aabb4e655307b3055b7263908ef) Thanks [@olivermrbl](https://github.com/olivermrbl)! - feat(dashboard): manage role permissions in a grouped matrix and show a per-group summary on the role page

- [#17759](https://github.com/medusajs/medusa/pull/17759) [`4380483`](https://github.com/medusajs/medusa/commit/438048300ad25f741789ba06e03883c90233b6c5) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(ui,dashboard): stop DatePicker from calling onChange when its value prop changes and setSearchParams being called twice

- [#17769](https://github.com/medusajs/medusa/pull/17769) [`1dd67d9`](https://github.com/medusajs/medusa/commit/1dd67d91267f97f7ca3185166dda12eb28291276) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): disable the product media Save button while media is uploading

- [#17747](https://github.com/medusajs/medusa/pull/17747) [`17fca1a`](https://github.com/medusajs/medusa/commit/17fca1ab50bb4488496aecff52b5ac9f4421917d) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): allow removing locales from the locales modal and label translation languages as locales

- [#17756](https://github.com/medusajs/medusa/pull/17756) [`1711c4c`](https://github.com/medusajs/medusa/commit/1711c4c5ce1b654e03a05202851737d6c4f754d3) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show an error toast when updating a user fails

- [#17045](https://github.com/medusajs/medusa/pull/17045) [`b6f9805`](https://github.com/medusajs/medusa/commit/b6f980509a365319d14ddb4fcbde81b7c5db2aff) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): add accessible title and description to the order edit modals

- [#17772](https://github.com/medusajs/medusa/pull/17772) [`6cb4ea1`](https://github.com/medusajs/medusa/commit/6cb4ea13764237ea1ab85a6b6d864def45e9883b) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show an error toast when updating product attributes fails

- [#17741](https://github.com/medusajs/medusa/pull/17741) [`9db3748`](https://github.com/medusajs/medusa/commit/9db37488d4be757b0139aac1e15fb79ed395fc6c) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - chore: remove the translation feature flag and enable the Translation Module by default

- Updated dependencies [[`3d9104d`](https://github.com/medusajs/medusa/commit/3d9104d131aa56e2490d14e3ed804d93592305fa), [`b89101c`](https://github.com/medusajs/medusa/commit/b89101ca53b1ab106549df31e0c38a50e755aefc), [`4380483`](https://github.com/medusajs/medusa/commit/438048300ad25f741789ba06e03883c90233b6c5), [`b89101c`](https://github.com/medusajs/medusa/commit/b89101ca53b1ab106549df31e0c38a50e755aefc), [`33af8f3`](https://github.com/medusajs/medusa/commit/33af8f3b4b581aabb4e655307b3055b7263908ef)]:
  - @medusajs/js-sdk@2.22.7
  - @medusajs/admin-shared@2.22.7
  - @medusajs/ui@4.2.14
  - @medusajs/icons@2.22.7

## 2.22.6

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.22.6
  - @medusajs/js-sdk@2.22.6
  - @medusajs/icons@2.22.6
  - @medusajs/ui@4.2.13

## 2.22.5

### Patch Changes

- [#17563](https://github.com/medusajs/medusa/pull/17563) [`a639480`](https://github.com/medusajs/medusa/commit/a63948083a6281465d5cf8c66308a1325001b760) Thanks [@kristianjakschnltg](https://github.com/kristianjakschnltg)! - feat(promotion,utils,types,medusa,dashboard): add target selection strategy for buy-get promotions

  Adds `application_method.target_selection_strategy` to choose which eligible items a Buy X Get Y promotion discounts. The default, `most_expensive_first`, keeps the current behaviour. `cheapest_first` discounts the cheapest eligible units across the cart: for "buy 3, get 1 free" with eight units priced 100 to 800, the 100 and 200 units are discounted instead of 100 and 500. The option is available in the admin promotion create and edit forms.

- [#17702](https://github.com/medusajs/medusa/pull/17702) [`f0c6591`](https://github.com/medusajs/medusa/commit/f0c65918e3b619fdc498a577ec0eb52f6b02313b) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard,ui,draft-order): replace deprecated lodash.isequal with dequal

- [#17687](https://github.com/medusajs/medusa/pull/17687) [`cc17c71`](https://github.com/medusajs/medusa/commit/cc17c713185046f26bf00e3ba23ad6df5639db00) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard): lint with the root ESLint flat config and update eslint to 10.13.0 and eslint-plugin-react-refresh to 0.5.7
- Updated dependencies [[`43ee8be`](https://github.com/medusajs/medusa/commit/43ee8be5405956a5bc1578b23e3725ef8b84f83e), [`f0c6591`](https://github.com/medusajs/medusa/commit/f0c65918e3b619fdc498a577ec0eb52f6b02313b)]:
  - @medusajs/ui@4.2.12
  - @medusajs/js-sdk@2.22.5
  - @medusajs/admin-shared@2.22.5
  - @medusajs/icons@2.22.5

## 2.22.4

### Patch Changes

- [#17667](https://github.com/medusajs/medusa/pull/17667) [`74827c2`](https://github.com/medusajs/medusa/commit/74827c2a849a9a7fdbb943ca9ffce4b26b670391) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show extension routes nested under Orders in the sidebar

- [#17662](https://github.com/medusajs/medusa/pull/17662) [`43c5ec2`](https://github.com/medusajs/medusa/commit/43c5ec2d2c16623546573cf1a5abc92fb41442c9) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): ask signed-in users to sign out before accepting an invite

- [#17674](https://github.com/medusajs/medusa/pull/17674) [`e3a2f38`](https://github.com/medusajs/medusa/commit/e3a2f3846c636f9df31bbc33af025896cb5e65b3) Thanks [@medusa-agents](https://github.com/apps/medusa-agents)! - fix(dashboard): keep list filters and page when going back through breadcrumbs

- [#17665](https://github.com/medusajs/medusa/pull/17665) [`82d65fc`](https://github.com/medusajs/medusa/commit/82d65fc804627839c62b441737757609386841e3) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): show the order summary footer buttons again

- [#17647](https://github.com/medusajs/medusa/pull/17647) [`199c263`](https://github.com/medusajs/medusa/commit/199c2635d3662e9a73c1949ef3d7974a6428d7f9) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: upgrade TypeScript to 6.0.3

- Updated dependencies [[`199c263`](https://github.com/medusajs/medusa/commit/199c2635d3662e9a73c1949ef3d7974a6428d7f9)]:
  - @medusajs/admin-shared@2.22.4
  - @medusajs/icons@2.22.4
  - @medusajs/js-sdk@2.22.4
  - @medusajs/ui@4.2.11

## 2.22.3

### Patch Changes

- [#17613](https://github.com/medusajs/medusa/pull/17613) [`f0697e1`](https://github.com/medusajs/medusa/commit/f0697e19c8705dd4390a5484abc2bbba2cf516e7) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(utils,dashboard,loyalty-plugin): add the Aruban Florin (AWG) currency

- [#17611](https://github.com/medusajs/medusa/pull/17611) [`ae1da4d`](https://github.com/medusajs/medusa/commit/ae1da4d88ac1ae9cbe345585426a29fac8790e59) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(admin-vite-plugin,dashboard,telemetry,draft-order): update babel to v8

- [#15620](https://github.com/medusajs/medusa/pull/15620) [`a6a4254`](https://github.com/medusajs/medusa/commit/a6a4254fb804ae671b778df15c1a5977826930b8) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,medusa,core-flows,framework,js-sdk,modules-sdk,types,utils,link-modules,rbac): end to end RBAC implementation

- Updated dependencies [[`a6a4254`](https://github.com/medusajs/medusa/commit/a6a4254fb804ae671b778df15c1a5977826930b8), [`6942022`](https://github.com/medusajs/medusa/commit/69420228b04b08149c7a5719600f8e1e4d8546e1)]:
  - @medusajs/js-sdk@2.22.3
  - @medusajs/ui@4.2.10
  - @medusajs/admin-shared@2.22.3
  - @medusajs/icons@2.22.3

## 2.22.2

### Patch Changes

- [#17528](https://github.com/medusajs/medusa/pull/17528) [`6d38bc8`](https://github.com/medusajs/medusa/commit/6d38bc8773d8db0b928872f6376c3ee9196970ae) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard,telemetry,draft-order): update @babel/runtime to ^7.29.10

- [#17527](https://github.com/medusajs/medusa/pull/17527) [`9d55082`](https://github.com/medusajs/medusa/commit/9d55082bf9706e45b148100808f4d4550b9105bc) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard,js-sdk,medusa): update qs to ^6.16.1

- [#17528](https://github.com/medusajs/medusa/pull/17528) [`6d38bc8`](https://github.com/medusajs/medusa/commit/6d38bc8773d8db0b928872f6376c3ee9196970ae) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard): update @tanstack/react-virtual to ^3.14.22

- [#17515](https://github.com/medusajs/medusa/pull/17515) [`7b34df3`](https://github.com/medusajs/medusa/commit/7b34df35bf8e57ce0d2ab2373a624dc2cc573ca5) Thanks [@dependabot](https://github.com/apps/dependabot)! - chore(deps): bump zod from 4.2.0 to 4.6.6

- [#17575](https://github.com/medusajs/medusa/pull/17575) [`2f0b2e9`](https://github.com/medusajs/medusa/commit/2f0b2e94d6fa7193386d83b1e72bb0fc65caeddf) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(types,utils,dashboard): update bignumber.js to 11.1.5

- [#17572](https://github.com/medusajs/medusa/pull/17572) [`842d781`](https://github.com/medusajs/medusa/commit/842d781152debf6cd6d4daafcd57cb1af295a841) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(deps): update admin and design-system UI dependencies (clsx 2.1.1, cmdk 1.1.1, copy-to-clipboard 4.0.2, date-fns 4.4.0, @dnd-kit/sortable 10.0.0 with @dnd-kit/core ^6.3.0, @hookform/resolvers 6.0.0, match-sorter 8.3.0, motion 14.6.0, react-currency-input-field 4.0.14, react-helmet-async 3.0.0, react-jwt 2.1.1, sonner 2.0.8)

- [#17567](https://github.com/medusajs/medusa/pull/17567) [`52caddd`](https://github.com/medusajs/medusa/commit/52cadddcf34fdbbc70be34aecd036d6885e8fa5d) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(deps): update development and test tooling (cross-env 10.1.0, esbuild 0.28.2, tsup 9.0.0, expect-type 1.4.0, @faker-js/faker 10.6.0, jsdom 30.1.3, @types/jsonwebtoken 9.0.10, msw 3.0.3, rimraf 6.1.3, Testing Library, turbo 2.11.10, @types/node 22, boxen 9.0.0, chalk 6.0.1, ci-info 4.4.0, commander 15.0.0, configstore 8.0.0, dotenv 18.0.9, execa 10.2.1, get-port 7.2.0, inquirer 14.2.4, @inquirer/checkbox 5.2.7, @inquirer/confirm 6.3.4, @inquirer/input 5.1.8, is-docker 4.0.0, meant 2.0.1, open 11.0.4, openapi3-ts 4.6.2, ora 9.4.1, @readme/openapi-parser 10.0.0, @redocly/cli 2.71.0, stack-trace 1.0.0, swagger-inline 8.1.0, yargs 18.2.0) and remove unused development dependencies; drop hosted-git-info from @medusajs/cli; fix the medusa-oas-cli circular patch recommendation crashing on references nested in inline schemas; `medusa-oas docs --preview` now serves a static Redoc 3 build since Redocly removed `preview-docs`; replace chalk with Node's built-in `util.styleText` in CommonJS packages; replace uuid with Node's built-in `crypto.randomUUID`; replace get-port with a built-in free-port helper in @medusajs/test-utils

- Updated dependencies [[`9d55082`](https://github.com/medusajs/medusa/commit/9d55082bf9706e45b148100808f4d4550b9105bc), [`6d38bc8`](https://github.com/medusajs/medusa/commit/6d38bc8773d8db0b928872f6376c3ee9196970ae), [`842d781`](https://github.com/medusajs/medusa/commit/842d781152debf6cd6d4daafcd57cb1af295a841), [`52caddd`](https://github.com/medusajs/medusa/commit/52cadddcf34fdbbc70be34aecd036d6885e8fa5d), [`80deffc`](https://github.com/medusajs/medusa/commit/80deffc6ffdbd39d49036749a9806667d4235050), [`5ac3fdc`](https://github.com/medusajs/medusa/commit/5ac3fdcbf82e818337d424852c778ce2ffd5e8e9)]:
  - @medusajs/js-sdk@2.22.2
  - @medusajs/ui@4.2.9
  - @medusajs/admin-shared@2.22.2
  - @medusajs/icons@2.22.2

## 2.22.1

### Patch Changes

- [#17459](https://github.com/medusajs/medusa/pull/17459) [`3a3207347379b065142895fb0740442fea5f4033`](https://github.com/medusajs/medusa/commit/3a3207347379b065142895fb0740442fea5f4033) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(utils,dashboard,loyalty-plugin): add the Haitian Gourde (HTG) currency

- [#17458](https://github.com/medusajs/medusa/pull/17458) [`8ef41c356312e73b76cdcf19be19cff80c466b76`](https://github.com/medusajs/medusa/commit/8ef41c356312e73b76cdcf19be19cff80c466b76) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): define missing build-time constants in the dev server config

- [#17438](https://github.com/medusajs/medusa/pull/17438) [`33deceee8465af8e04f0cfa77090c2208db51658`](https://github.com/medusajs/medusa/commit/33deceee8465af8e04f0cfa77090c2208db51658) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): let Enter activate buttons and links inside modal and drawer forms

- [#17469](https://github.com/medusajs/medusa/pull/17469) [`6917a271ff2dd5afbd98c27bdca44c6bdfbd1630`](https://github.com/medusajs/medusa/commit/6917a271ff2dd5afbd98c27bdca44c6bdfbd1630) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): apply the product list filters to product exports

- [#17431](https://github.com/medusajs/medusa/pull/17431) [`879fb81983bc33ae3901a9aecba63dfebe040c43`](https://github.com/medusajs/medusa/commit/879fb81983bc33ae3901a9aecba63dfebe040c43) Thanks [@vethan](https://github.com/vethan)! - fix(order,dashboard): stop return requests exceeding the returnable quantity. Units already received or dismissed on an earlier return are no longer counted as available to return, and the return, exchange and claim forms cap the quantity input at the returnable quantity.

- [#17445](https://github.com/medusajs/medusa/pull/17445) [`8604053686b9b4c5bf033f03dc32412f9de902ce`](https://github.com/medusajs/medusa/commit/8604053686b9b4c5bf033f03dc32412f9de902ce) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(dashboard): stop product media edit on failed upload and show the error

- Updated dependencies [[`7c3b0339379efeda7863f48b9f60e3391cece091`](https://github.com/medusajs/medusa/commit/7c3b0339379efeda7863f48b9f60e3391cece091), [`89f67a6a0bc8183fb5fa3243138a2d38e247774c`](https://github.com/medusajs/medusa/commit/89f67a6a0bc8183fb5fa3243138a2d38e247774c)]:
  - @medusajs/js-sdk@2.22.1
  - @medusajs/ui@4.2.8
  - @medusajs/admin-shared@2.22.1
  - @medusajs/icons@2.22.1

## 2.22.0

### Minor Changes

- [#17089](https://github.com/medusajs/medusa/pull/17089) [`d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a`](https://github.com/medusajs/medusa/commit/d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: drop Node.js 20 support and require Node.js v22.22.0 or later

### Patch Changes

- [#17084](https://github.com/medusajs/medusa/pull/17084) [`72ad0d0ed4f99f43ea4a25e892bea67f3760b426`](https://github.com/medusajs/medusa/commit/72ad0d0ed4f99f43ea4a25e892bea67f3760b426) Thanks [@azzliang6](https://github.com/azzliang6)! - fix(dashboard): include fields in region detail loader query key so an incomplete cached region isn't reused

- [#17112](https://github.com/medusajs/medusa/pull/17112) [`f5a7defac0c0b7bfa7e823d69daa0ff6e76f3819`](https://github.com/medusajs/medusa/commit/f5a7defac0c0b7bfa7e823d69daa0ff6e76f3819) Thanks [@ankitbuilds99](https://github.com/ankitbuilds99)! - fix(dashboard): show collection update errors in the admin edit form.

- [#17309](https://github.com/medusajs/medusa/pull/17309) [`ba64b9f46f7eb6b3378f68096532f897003703b8`](https://github.com/medusajs/medusa/commit/ba64b9f46f7eb6b3378f68096532f897003703b8) Thanks [@medusa-agents](https://github.com/apps/medusa-agents)! - fix(dashboard): Load additional pages in product organization comboboxes

- [#17199](https://github.com/medusajs/medusa/pull/17199) [`665e494019cabd3f4b89cce3242c31f12b657702`](https://github.com/medusajs/medusa/commit/665e494019cabd3f4b89cce3242c31f12b657702) Thanks [@soroush2025](https://github.com/soroush2025)! - feat(dashboard): add Iran's provinces to the country-states data

  Iran (`IR`) had no sub-national entries in `country-states.ts`, so the
  province select was disabled for Iranian addresses and province-level tax
  regions could not be created from the dashboard. The 31 ISO 3166-2:IR
  provinces (`IR-00` Markazi through `IR-30` Alborz) are now included.

- [#17083](https://github.com/medusajs/medusa/pull/17083) [`a49dd4d78fdfad0bba8708bc3ef78e1aaae79123`](https://github.com/medusajs/medusa/commit/a49dd4d78fdfad0bba8708bc3ef78e1aaae79123) Thanks [@Stratkoss](https://github.com/Stratkoss)! - fix(i18n): use Czech genitive plural for counts of 5 and above

- [#17197](https://github.com/medusajs/medusa/pull/17197) [`11e0269bda3769ecd9cff1c1d66bdde4ad4de559`](https://github.com/medusajs/medusa/commit/11e0269bda3769ecd9cff1c1d66bdde4ad4de559) Thanks [@soroush2025](https://github.com/soroush2025)! - fix(dashboard): remove stale keys from the Persian translation

  The Persian (`fa`) translation file contained 18 keys that are not in
  `en.json`: 15 camelCase `app.search.groups.*` names that were renamed
  to snake_case, and three tax keys (`taxRegions.create.errors.rateIsRequired`,
  `taxRegions.create.errors.nameIsRequired`, `taxes.taxRate.editTaxRate`)
  that were removed from `en.json`. i18next could never reach them, and the
  translation schema rejects additional properties, so
  `yarn i18n:validate fa.json` failed.

  No Persian value is modified and no keys are added.

- [#16669](https://github.com/medusajs/medusa/pull/16669) [`7906936a5f360acee5f0b8790919e959c7e4a2eb`](https://github.com/medusajs/medusa/commit/7906936a5f360acee5f0b8790919e959c7e4a2eb) Thanks [@vansh17June](https://github.com/vansh17June)! - fix(dashboard): render refund reason selector in balance settlement refund form

- [#17354](https://github.com/medusajs/medusa/pull/17354) [`69d91769294aa42034e72a55325ac661e57edb8b`](https://github.com/medusajs/medusa/commit/69d91769294aa42034e72a55325ac661e57edb8b) Thanks [@sradevski](https://github.com/sradevski)! - fix(dashboard): filter search reindex by `id` instead of the nonexistent `ids` property

- [#17166](https://github.com/medusajs/medusa/pull/17166) [`bf69d091b2dc3f86655e3067533c953f2138e258`](https://github.com/medusajs/medusa/commit/bf69d091b2dc3f86655e3067533c953f2138e258) Thanks [@sradevski](https://github.com/sradevski)! - fix(dashboard): keep payment provider identifiers that contain underscores, such as Medusa Payments account IDs, and show formatted provider names on order payments

- [#17061](https://github.com/medusajs/medusa/pull/17061) [`d5e01f88a32961fda4550bf54b6014ce4e5a64ba`](https://github.com/medusajs/medusa/commit/d5e01f88a32961fda4550bf54b6014ce4e5a64ba) Thanks [@PINYOPATTANAWASANPORN](https://github.com/PINYOPATTANAWASANPORN)! - fix(dashboard): use display_name from API in regions table countries cell

- [#17118](https://github.com/medusajs/medusa/pull/17118) [`146c46b0ad1146b40595c8ef586c4d5890982603`](https://github.com/medusajs/medusa/commit/146c46b0ad1146b40595c8ef586c4d5890982603) Thanks [@theluckystrike](https://github.com/theluckystrike)! - fix(dashboard): restore dropped placeholders and Trans tags in the ar, el, es, fr and ptPT locales

- [#17382](https://github.com/medusajs/medusa/pull/17382) [`1db74006ede40300afe64970024688a1a9c2a936`](https://github.com/medusajs/medusa/commit/1db74006ede40300afe64970024688a1a9c2a936) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: ship AGENTS.md in published packages and add agent discovery fields to package.json

- [#17154](https://github.com/medusajs/medusa/pull/17154) [`d37c79548bad6e9ef2ad00cfa63bdcf4be123ba4`](https://github.com/medusajs/medusa/commit/d37c79548bad6e9ef2ad00cfa63bdcf4be123ba4) Thanks [@AndyMik90](https://github.com/AndyMik90)! - feat(dashboard): allow removing tracking rows in the create shipment form

- [#16142](https://github.com/medusajs/medusa/pull/16142) [`a491ca71f438e1f35a496d63d29141e15bc56c93`](https://github.com/medusajs/medusa/commit/a491ca71f438e1f35a496d63d29141e15bc56c93) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard, core-flows, js-sdk, types, medusa): add export customers feature

- Updated dependencies [[`d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a`](https://github.com/medusajs/medusa/commit/d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a), [`c522ce6c070a85ed735fa0e1ea281b7641935a96`](https://github.com/medusajs/medusa/commit/c522ce6c070a85ed735fa0e1ea281b7641935a96), [`1db74006ede40300afe64970024688a1a9c2a936`](https://github.com/medusajs/medusa/commit/1db74006ede40300afe64970024688a1a9c2a936), [`a491ca71f438e1f35a496d63d29141e15bc56c93`](https://github.com/medusajs/medusa/commit/a491ca71f438e1f35a496d63d29141e15bc56c93), [`0e64e7da490fb3c8b8b6255f28cd76a2508be1a3`](https://github.com/medusajs/medusa/commit/0e64e7da490fb3c8b8b6255f28cd76a2508be1a3)]:
  - @medusajs/js-sdk@2.22.0
  - @medusajs/admin-shared@2.22.0
  - @medusajs/icons@2.22.0
  - @medusajs/ui@4.2.7

## 2.21.2

### Patch Changes

- [#17007](https://github.com/medusajs/medusa/pull/17007) [`c6d976019f3396d53f6d0b5f8c9911b3710ea559`](https://github.com/medusajs/medusa/commit/c6d976019f3396d53f6d0b5f8c9911b3710ea559) Thanks [@theluckystrike](https://github.com/theluckystrike)! - add missing hungarian translations in admin dashboard

- [#16846](https://github.com/medusajs/medusa/pull/16846) [`61d82cb5e3cb0948044af4e5e33b37151b4b66f3`](https://github.com/medusajs/medusa/commit/61d82cb5e3cb0948044af4e5e33b37151b4b66f3) Thanks [@luxapan](https://github.com/luxapan)! - fix(dashboard): internationalize order payment status and labels in Admin

- [#16720](https://github.com/medusajs/medusa/pull/16720) [`f50015bcc7d67dab84a2c23994b1204925426453`](https://github.com/medusajs/medusa/commit/f50015bcc7d67dab84a2c23994b1204925426453) Thanks [@NikhilDhillon](https://github.com/NikhilDhillon)! - fix(dashboard): add readable validation messages to create region form

- [#16742](https://github.com/medusajs/medusa/pull/16742) [`a345cc91c7c79c3ef1746576f87e4c96459a3268`](https://github.com/medusajs/medusa/commit/a345cc91c7c79c3ef1746576f87e4c96459a3268) Thanks [@Minhal128](https://github.com/Minhal128)! - fix(dashboard): point refund and return reason row links at their edit routes

- [#16728](https://github.com/medusajs/medusa/pull/16728) [`4e1b6fb5732083a323e499d4403739932eb4c122`](https://github.com/medusajs/medusa/commit/4e1b6fb5732083a323e499d4403739932eb4c122) Thanks [@Asgabani](https://github.com/Asgabani)! - fix(dashboard): correct shipping profile row link path

  The configurable shipping profile list table's `getRowHref` built `/settings/shipping-profiles/:id`, which 404s, instead of `/settings/locations/shipping-profiles/:id`, where the route is actually registered. Clicking a row in the shipping profiles list now navigates correctly.

- Updated dependencies []:
  - @medusajs/admin-shared@2.21.2
  - @medusajs/js-sdk@2.21.2
  - @medusajs/icons@2.21.2
  - @medusajs/ui@4.2.6

## 2.21.1

### Patch Changes

- [#16820](https://github.com/medusajs/medusa/pull/16820) [`011fa44f688e79f1c3fc4827427257f7fef1b797`](https://github.com/medusajs/medusa/commit/011fa44f688e79f1c3fc4827427257f7fef1b797) Thanks [@Markheris](https://github.com/Markheris)! - fix(dashboard): add the 306 Turkish translations missing from tr.json

- [#16852](https://github.com/medusajs/medusa/pull/16852) [`4e1b75a165ed1247d859de1c4a2d28ba04556b9f`](https://github.com/medusajs/medusa/commit/4e1b75a165ed1247d859de1c4a2d28ba04556b9f) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): disable store credit option when there's no outstanding amount or the customer is a guest

- [#16746](https://github.com/medusajs/medusa/pull/16746) [`7c99bdb0ae07d1a88a40800002bed109ac8fff1d`](https://github.com/medusajs/medusa/commit/7c99bdb0ae07d1a88a40800002bed109ac8fff1d) Thanks [@SanteriMoilanen](https://github.com/SanteriMoilanen)! - Add Finnish (fi) admin translation

- [#16677](https://github.com/medusajs/medusa/pull/16677) [`5af555bd8c028db2fa4dbaccb64c4c453997be8d`](https://github.com/medusajs/medusa/commit/5af555bd8c028db2fa4dbaccb64c4c453997be8d) Thanks [@MarcelRoblek](https://github.com/MarcelRoblek)! - fix(dashboard): include shipping_address in order list query so Country column renders

- [#16894](https://github.com/medusajs/medusa/pull/16894) [`854a42c10f14735785fccf74b2f0b53b3b46204f`](https://github.com/medusajs/medusa/commit/854a42c10f14735785fccf74b2f0b53b3b46204f) Thanks [@sradevski](https://github.com/sradevski)! - feat(medusa,search,core-flows,types,js-sdk,dashboard): delete a search index and everything built for it

  `DELETE /admin/search-indexes/:id` drops every physical index ever built for an
  index, along with its versions and sync history, so the next migration recreates
  it from scratch at version 1. Useful when an index' physical state has drifted
  past what a reindex can repair.

  Available as `searchModuleService.deleteIndex`, `deleteSearchIndexWorkflow`,
  `sdk.admin.search.deleteIndex`, and a confirmed action in the admin dashboard.

- Updated dependencies [[`854a42c10f14735785fccf74b2f0b53b3b46204f`](https://github.com/medusajs/medusa/commit/854a42c10f14735785fccf74b2f0b53b3b46204f)]:
  - @medusajs/js-sdk@2.21.1
  - @medusajs/admin-shared@2.21.1
  - @medusajs/icons@2.21.1
  - @medusajs/ui@4.2.5

## 2.21.0

### Patch Changes

- [#16587](https://github.com/medusajs/medusa/pull/16587) [`c511dbb072270b01cddc52a0b77040701ffe34ff`](https://github.com/medusajs/medusa/commit/c511dbb072270b01cddc52a0b77040701ffe34ff) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - chore(dashboard,medusa): name admin search entities after their graph entity

- [#16366](https://github.com/medusajs/medusa/pull/16366) [`b4081fe878bf8578cd7df672e52b83d97a00984a`](https://github.com/medusajs/medusa/commit/b4081fe878bf8578cd7df672e52b83d97a00984a) Thanks [@sansynx](https://github.com/sansynx)! - fix(dashboard): inventory kit inputs written to wrong variant when earlier variants are filtered out

- [#16719](https://github.com/medusajs/medusa/pull/16719) [`0ef6fa815681dfd1771ece1edc921ffbfbc2ef4b`](https://github.com/medusajs/medusa/commit/0ef6fa815681dfd1771ece1edc921ffbfbc2ef4b) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard, types, medusa): add support for metadata management for promotions

- [#16763](https://github.com/medusajs/medusa/pull/16763) [`b16a37bd23e13bee8f4f6a332e30e8f6da1bd704`](https://github.com/medusajs/medusa/commit/b16a37bd23e13bee8f4f6a332e30e8f6da1bd704) Thanks [@owlcode](https://github.com/owlcode)! - fix(dashboard): add missing Polish translations

  The Polish (`pl`) translation file covered 2105 of the 2438 keys in
  `en.json`, so 441 keys fell through to the English fallback inside an
  otherwise Polish dashboard. The gaps included very common labels such as
  `actions.saveChanges`, `actions.manage`, `general.selectAll` and the whole
  `layout.customize*` group, as well as entire newer domains: `roles`,
  `policies`, `permissions`, `translations`, `searchIndexes`,
  `propertyLabels`, `views`, `productOptions`, `priceLists.quantityPricing`
  and two-factor auth in both `profile.mfa` and `login.mfa`.

  - Add the 441 missing keys. Polish plural groups are expanded to all four
    categories its `plural-config.json` declares (`one`, `few`, `many`,
    `other`), so the 441 English keys become 451 Polish entries.
  - Remove 15 stale `app.search.groups.*` keys (`customerGroup`,
    `productVariant`, `category`, ...). These were renamed to snake_case
    (`customer_group`, `product_variant`, `product_category`, ...), so the
    camelCase names were dead code i18next could never reach and the
    translation schema rejects them.

  No pre-existing Polish value is modified or dropped. `yarn i18n:validate
pl.json` failed before this change and now passes.

- [#16288](https://github.com/medusajs/medusa/pull/16288) [`3b4a8d55b51b414182166f4ba03389a02e87b0be`](https://github.com/medusajs/medusa/commit/3b4a8d55b51b414182166f4ba03389a02e87b0be) Thanks [@lazerg](https://github.com/lazerg)! - fix(dashboard): add global add-row action to metadata editor

- [#16393](https://github.com/medusajs/medusa/pull/16393) [`d7f848706941820a6bf6d95021f012111c9e98fc`](https://github.com/medusajs/medusa/commit/d7f848706941820a6bf6d95021f012111c9e98fc) Thanks [@lazerg](https://github.com/lazerg)! - fix(dashboard): strip the table query prefix in the product tag list loader

- [#16506](https://github.com/medusajs/medusa/pull/16506) [`c0a60497b829113966a0fb40c02de9755b215a4a`](https://github.com/medusajs/medusa/commit/c0a60497b829113966a0fb40c02de9755b215a4a) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(dashboard,js-sdk): export common components, hooks

- Updated dependencies [[`c0a60497b829113966a0fb40c02de9755b215a4a`](https://github.com/medusajs/medusa/commit/c0a60497b829113966a0fb40c02de9755b215a4a)]:
  - @medusajs/js-sdk@2.21.0
  - @medusajs/admin-shared@2.21.0
  - @medusajs/icons@2.21.0
  - @medusajs/ui@4.2.4

## 2.20.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/js-sdk@2.20.1
  - @medusajs/admin-shared@2.20.1
  - @medusajs/icons@2.20.1
  - @medusajs/ui@4.2.3

## 2.20.0

### Patch Changes

- [#16455](https://github.com/medusajs/medusa/pull/16455) [`b33f14a334769e9265b2c7ff1b120db183bc1e07`](https://github.com/medusajs/medusa/commit/b33f14a334769e9265b2c7ff1b120db183bc1e07) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): reload on preload error

- [#16557](https://github.com/medusajs/medusa/pull/16557) [`a1a784b66ac872b1a863ae23180630ebf2bf839a`](https://github.com/medusajs/medusa/commit/a1a784b66ac872b1a863ae23180630ebf2bf839a) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,draft-order): show inventory availability in relevant screens

- [#16513](https://github.com/medusajs/medusa/pull/16513) [`1a9fe477d265e8861ca68ef9a445b40d006b28ca`](https://github.com/medusajs/medusa/commit/1a9fe477d265e8861ca68ef9a445b40d006b28ca) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): remove duplicate Medusa Cloud auth button

- [#16450](https://github.com/medusajs/medusa/pull/16450) [`e528fc5bd2cbcd9995694953580a20e525eafb9c`](https://github.com/medusajs/medusa/commit/e528fc5bd2cbcd9995694953580a20e525eafb9c) Thanks [@lazerg](https://github.com/lazerg)! - fix(dashboard): set the lang attribute on the html element

- [#16006](https://github.com/medusajs/medusa/pull/16006) [`5796a0c00f35eba2533847f6697fae8d7c282ae7`](https://github.com/medusajs/medusa/commit/5796a0c00f35eba2533847f6697fae8d7c282ae7) Thanks [@iruzen-dono](https://github.com/iruzen-dono)! - fix(dashboard): handle deleted stock locations in order fulfillment section

- [#16638](https://github.com/medusajs/medusa/pull/16638) [`01e23d60538bd97b1bde471ddd3e5196a5b56094`](https://github.com/medusajs/medusa/commit/01e23d60538bd97b1bde471ddd3e5196a5b56094) Thanks [@PranshulSoni](https://github.com/PranshulSoni)! - fix(dashboard): fill missing plural forms in Polish translations

  The Polish (`pl`) translation file was missing several CLDR plural categories
  its own plural-config.json declares, so a count that resolved to a category
  the file did not define (e.g. `few` for 2-4 items in `dataGrid.errors.count`)
  fell through to the English fallback inside an otherwise Polish screen.

  - `dataGrid.errors.count`: add `count_few` and `count_many`. Polish CLDR
    plural rules: 1 -> `one`, 2-4 and 22-24 -> `few`, 5-21 and 25+ -> `many`.
    The file had only `count_one` and `count_other`, so counts of 2, 3, 4,
    22, 23, or 24 rendered in English.
  - `orders.fulfillment.error.wrongQuantity`: add `wrongQuantity_one`,
    `wrongQuantity_few`, and `wrongQuantity_many`. The file had only the
    bare `wrongQuantity` (which is itself the `_one` form, "Tylko jeden
    produkt jest dostępny do realizacji") and `wrongQuantity_other`, so
    counts of 2-4 and 5-21/25+ rendered in English.
  - Remove the orphan `dataGrid.errors.numberOfKeys_few` and
    `dataGrid.errors.numberOfKeys_many`. The English source of truth
    (`en.json`) does not declare a `dataGrid.errors.numberOfKeys` key, so
    these Polish variants were dead code i18next could never reach. The
    issue's own table identified these as part of Polish's
    `incomplete=3` count even though they were not real missing forms
    and could not be fixed by adding translations.

- [#16477](https://github.com/medusajs/medusa/pull/16477) [`a6fff7ec920f3fa15b2f35429e186ebd76d0f1d4`](https://github.com/medusajs/medusa/commit/a6fff7ec920f3fa15b2f35429e186ebd76d0f1d4) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,settings): support fractional quantities and unit of measure in dashboard

- [#16495](https://github.com/medusajs/medusa/pull/16495) [`9dd56bf579747aa1f191c4990c90e91a168b634e`](https://github.com/medusajs/medusa/commit/9dd56bf579747aa1f191c4990c90e91a168b634e) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): fix create fulfillment form select pagination issues

- [#16425](https://github.com/medusajs/medusa/pull/16425) [`7e421e0f0c60abf64bcfeccea93071202ec78d55`](https://github.com/medusajs/medusa/commit/7e421e0f0c60abf64bcfeccea93071202ec78d55) Thanks [@sradevski](https://github.com/sradevski)! - Add support for configuring the global search in admin

- [#16402](https://github.com/medusajs/medusa/pull/16402) [`321efe20e56d1d11b88974d80cd713e928763e80`](https://github.com/medusajs/medusa/commit/321efe20e56d1d11b88974d80cd713e928763e80) Thanks [@lvkmsk](https://github.com/lvkmsk)! - Update Russian (ru) admin translations: add missing keys, add Russian plural forms (\_few/\_many), fix mistranslations

- [#16415](https://github.com/medusajs/medusa/pull/16415) [`c5d55adb2375d19b8ae3be750e9aca52cf22e964`](https://github.com/medusajs/medusa/commit/c5d55adb2375d19b8ae3be750e9aca52cf22e964) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,medusa,js-sdk,types): request and copy reset password link from dashboard

- [#16594](https://github.com/medusajs/medusa/pull/16594) [`3914a322c5257742c977468d9aa5bf088953b511`](https://github.com/medusajs/medusa/commit/3914a322c5257742c977468d9aa5bf088953b511) Thanks [@dhruvdavest07](https://github.com/dhruvdavest07)! - fix(dashboard): give the workflow execution state column its own translation key

- Updated dependencies [[`7e421e0f0c60abf64bcfeccea93071202ec78d55`](https://github.com/medusajs/medusa/commit/7e421e0f0c60abf64bcfeccea93071202ec78d55), [`c5d55adb2375d19b8ae3be750e9aca52cf22e964`](https://github.com/medusajs/medusa/commit/c5d55adb2375d19b8ae3be750e9aca52cf22e964)]:
  - @medusajs/admin-shared@2.20.0
  - @medusajs/js-sdk@2.20.0
  - @medusajs/icons@2.20.0
  - @medusajs/ui@4.2.2

## 2.19.0

### Minor Changes

- [#16314](https://github.com/medusajs/medusa/pull/16314) [`5105fec20908cf7bcd7f5f859674acdd8a38b982`](https://github.com/medusajs/medusa/commit/5105fec20908cf7bcd7f5f859674acdd8a38b982) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard): upgrade to react-router 7

  **Breaking:** projects must bump their own `react-router-dom` dependency to 7.x.

  Left at v6, a project ends up with two router installations: its own v6 plus v7 for the dashboard. The dashboard is built against v7 while the admin bundler resolves `react-router-dom` from the project root, so plugin admin extensions get v6 hooks inside a v7 router and fail with _"useNavigate() may be used only in the context of a Router"_. Bumping the project's own dependency collapses this back to a single copy.

  For admin extension authors: `json()` and `defer()` were removed in react-router 7 — return a `Response` and a plain object respectively. `UIMatch.data` is deprecated in favour of `UIMatch.loaderData`. `react-router-dom` remains a valid import specifier and is still externalized by `medusa plugin:build`, but it is removed in react-router 8, so plan to import from `react-router` instead.

### Patch Changes

- [`60346987f74cc606d6864df765e7d4b007def3fe`](undefined) - fix(dashboard): fix active sidebar link detection

- [#16208](https://github.com/medusajs/medusa/pull/16208) [`43cdf13c724dc99c08d6f625cfccc3dd28d2bc0c`](https://github.com/medusajs/medusa/commit/43cdf13c724dc99c08d6f625cfccc3dd28d2bc0c) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard,draft-order): update @hookform/resolvers and react-hook-form to show validation errors in admin forms

- [`b0520082670752ec09b34ea9fac2a1b9422b8cdd`](undefined) - fix(dashboard): hide Property Labels settings item unless view_configurations is enabled

- [#16223](https://github.com/medusajs/medusa/pull/16223) [`e2b2a5c5c2c51dfc0973b024d4cbb5c6c2f49158`](https://github.com/medusajs/medusa/commit/e2b2a5c5c2c51dfc0973b024d4cbb5c6c2f49158) Thanks [@srindom](https://github.com/srindom)! - feat(core-flows,medusa,dashboard,js-sdk,types): add inventory item export with per-location levels

- [#16238](https://github.com/medusajs/medusa/pull/16238) [`18e02fb06f5c925c0b3ebc1943407bf58f83e7b7`](https://github.com/medusajs/medusa/commit/18e02fb06f5c925c0b3ebc1943407bf58f83e7b7) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(core-flows,dashboard,js-sdk, medusa,types,utils): support notification preferences for order edits

- [`438271818d8a3d10470fe838a6ac5c994019620c`](undefined) - fix(dashboard): use order's own currency code in the configurable order list total column

- [`fb4a498f3a425b2a13a41de65ac3d88b25dc4793`](undefined) - fix(dashboard): show full product/variant name via tooltip in the price list and variant pricing grids

- [#16023](https://github.com/medusajs/medusa/pull/16023) [`3ff26b6f7f036392ad1a97e67daea6b83c3fee23`](https://github.com/medusajs/medusa/commit/3ff26b6f7f036392ad1a97e67daea6b83c3fee23) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(auth-oidc,dashboard,auth,js-sdk,types,medusa): generic OIDC auth provider

- Updated dependencies [[`8f03b13a6137047ce36f61a9bb033879395f9345`](undefined), [`5105fec20908cf7bcd7f5f859674acdd8a38b982`](https://github.com/medusajs/medusa/commit/5105fec20908cf7bcd7f5f859674acdd8a38b982), [`e2b2a5c5c2c51dfc0973b024d4cbb5c6c2f49158`](https://github.com/medusajs/medusa/commit/e2b2a5c5c2c51dfc0973b024d4cbb5c6c2f49158), [`18e02fb06f5c925c0b3ebc1943407bf58f83e7b7`](https://github.com/medusajs/medusa/commit/18e02fb06f5c925c0b3ebc1943407bf58f83e7b7), [`f16a505cb0ccfc103ca393847bb819e8f7c6255a`](undefined), [`3ff26b6f7f036392ad1a97e67daea6b83c3fee23`](https://github.com/medusajs/medusa/commit/3ff26b6f7f036392ad1a97e67daea6b83c3fee23)]:
  - @medusajs/admin-shared@2.19.0
  - @medusajs/icons@2.19.0
  - @medusajs/js-sdk@2.19.0
  - @medusajs/ui@4.2.1

## 2.18.0

### Minor Changes

- [#16025](https://github.com/medusajs/medusa/pull/16025) [`e61285a935b0cae42603f8bb9e10569fd0a51169`](https://github.com/medusajs/medusa/commit/e61285a935b0cae42603f8bb9e10569fd0a51169) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,settings,ui,types): implement configurable data tables end to end in admin dashboard

### Patch Changes

- [#15948](https://github.com/medusajs/medusa/pull/15948) [`b83aeae9b03e52dedbf3cd37be5f838e23875014`](https://github.com/medusajs/medusa/commit/b83aeae9b03e52dedbf3cd37be5f838e23875014) Thanks [@KMLnk](https://github.com/KMLnk)! - feat(dashboard,utils,loyalty-plugin): Add Iranian Toman (IRT) to the default currency list

- [#15797](https://github.com/medusajs/medusa/pull/15797) [`6d1622265c96e2417b64aa69fd867a89522e6b76`](https://github.com/medusajs/medusa/commit/6d1622265c96e2417b64aa69fd867a89522e6b76) Thanks [@BIGSUS24](https://github.com/BIGSUS24)! - feat(dashboard,utils,loyalty-plugin): Add AOA (Angolan Kwanza) to the default currency list and stop the admin region editor from crashing on unknown currency codes

- [#16130](https://github.com/medusajs/medusa/pull/16130) [`a207803c49a9d0c93e6fcb388e58ec7ccfedee32`](https://github.com/medusajs/medusa/commit/a207803c49a9d0c93e6fcb388e58ec7ccfedee32) Thanks [@Ligament](https://github.com/Ligament)! - fix(dashboard): allow the same conditional shipping option price amount for different cart item total conditions

- [#15942](https://github.com/medusajs/medusa/pull/15942) [`8ba72c8c53053e5df02c13c971609189dccac31a`](https://github.com/medusajs/medusa/commit/8ba72c8c53053e5df02c13c971609189dccac31a) Thanks [@MahinAnowar](https://github.com/MahinAnowar)! - fix(dashboard): don't send or accept an empty price rules object when updating price list prices

- [#15902](https://github.com/medusajs/medusa/pull/15902) [`306c22d4adab81d8041fc38d50addc60064cba37`](https://github.com/medusajs/medusa/commit/306c22d4adab81d8041fc38d50addc60064cba37) Thanks [@khchen-doit](https://github.com/khchen-doit)! - fix(dashboard): prevent product option badges from overlapping when option values are very long

- [#16018](https://github.com/medusajs/medusa/pull/16018) [`008d4156eeec878d68122d0ed15027211a83dcda`](https://github.com/medusajs/medusa/commit/008d4156eeec878d68122d0ed15027211a83dcda) Thanks [@MahinAnowar](https://github.com/MahinAnowar)! - fix(dashboard): don't mark promotions with per-attribute campaign budgets as expired

- [#16083](https://github.com/medusajs/medusa/pull/16083) [`d6b2a87da1dbfd065336c80e41cb7c086dc2a340`](https://github.com/medusajs/medusa/commit/d6b2a87da1dbfd065336c80e41cb7c086dc2a340) Thanks [@dependabot](https://github.com/apps/dependabot)! - chore(create-medusa-app, admin-bundler, dashboard, core-flows, framework, js-sdk, medusa): dependabot dependencies update

- [#15926](https://github.com/medusajs/medusa/pull/15926) [`c2fc62507a54f0ab73367d4369c783bbbdccf022`](https://github.com/medusajs/medusa/commit/c2fc62507a54f0ab73367d4369c783bbbdccf022) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(core-flows,medusa,types,js-sdk,dashboard): transfer order to guest customer

- [#15950](https://github.com/medusajs/medusa/pull/15950) [`503e4ba59a152c349982974f152caf993c9126fe`](https://github.com/medusajs/medusa/commit/503e4ba59a152c349982974f152caf993c9126fe) Thanks [@Tusharkhadde](https://github.com/Tusharkhadde)! - fix(dashboard): use total count instead of page length for product type products table pagination

- [#14661](https://github.com/medusajs/medusa/pull/14661) [`8f97e3f3710a2bae662415dac7098e1c6e60c3c9`](https://github.com/medusajs/medusa/commit/8f97e3f3710a2bae662415dac7098e1c6e60c3c9) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,admin-vite-plugin,admin-shared,ui,settings,js-sdk,types): view configuration UI enhancements — dynamic filter/sort resolution, custom cell renderer registration, property labels management UI

- [#15752](https://github.com/medusajs/medusa/pull/15752) [`2abcad9ad02782044257f038069227665a09362d`](https://github.com/medusajs/medusa/commit/2abcad9ad02782044257f038069227665a09362d) Thanks [@merkelis-p](https://github.com/merkelis-p)! - fix(dashboard): Fix a Rules of Hooks violation in `RouteFocusModal`: `useStateAwareTo` was
  called conditionally inside a ternary
  (`typeof prev === "number" ? prev : useStateAwareTo(prev)`, suppressed with
  `eslint-disable react-hooks/rules-of-hooks`). `useStateAwareTo` now accepts a
  `number` and returns it unchanged, so it can be called unconditionally.

- [#16132](https://github.com/medusajs/medusa/pull/16132) [`1ffae136d60f0c4e881fa9a0c80b51838e198205`](https://github.com/medusajs/medusa/commit/1ffae136d60f0c4e881fa9a0c80b51838e198205) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): fix edit reservartion form not showing anything

- [#16127](https://github.com/medusajs/medusa/pull/16127) [`36915a5f02b7ec25bc5aba757c11e92187aa1bb6`](https://github.com/medusajs/medusa/commit/36915a5f02b7ec25bc5aba757c11e92187aa1bb6) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard): pass order ID as a query parameter in storefront payment link

- [#16020](https://github.com/medusajs/medusa/pull/16020) [`daa9214cc6714eb74944a33677c2414e996f3de2`](https://github.com/medusajs/medusa/commit/daa9214cc6714eb74944a33677c2414e996f3de2) Thanks [@andrewaltos](https://github.com/andrewaltos)! - fix(dashboard): sorting countries by name or code no longer throws error

- [#15923](https://github.com/medusajs/medusa/pull/15923) [`d5c6d183e187a24d5cf6d39bca8d79d72a4f1f71`](https://github.com/medusajs/medusa/commit/d5c6d183e187a24d5cf6d39bca8d79d72a4f1f71) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,medusa,types): filter notifications in admin dashboard for logged in user

- [#15925](https://github.com/medusajs/medusa/pull/15925) [`4f12b2eee5a916153badd07f3a9f44212ced24f1`](https://github.com/medusajs/medusa/commit/4f12b2eee5a916153badd07f3a9f44212ced24f1) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): resizable datagrid columns

- [#15984](https://github.com/medusajs/medusa/pull/15984) [`e765a7e6b5e9eafff510218f9884e867e2d6e224`](https://github.com/medusajs/medusa/commit/e765a7e6b5e9eafff510218f9884e867e2d6e224) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(admin-vite-plugin,dashboard): add config.label to document title resolution seo fallback

- [#15985](https://github.com/medusajs/medusa/pull/15985) [`c3450525267a77d5b1e18e6f49fe8f6d1cfaf865`](https://github.com/medusajs/medusa/commit/c3450525267a77d5b1e18e6f49fe8f6d1cfaf865) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): fixes to sidebar styling for layout configuration

- Updated dependencies [[`e61285a935b0cae42603f8bb9e10569fd0a51169`](https://github.com/medusajs/medusa/commit/e61285a935b0cae42603f8bb9e10569fd0a51169), [`57ef861b0aae5062d591fd2fcd8bbfae5702a699`](https://github.com/medusajs/medusa/commit/57ef861b0aae5062d591fd2fcd8bbfae5702a699), [`d75e69a5492e1d9915fce3f117668d08c78faefd`](https://github.com/medusajs/medusa/commit/d75e69a5492e1d9915fce3f117668d08c78faefd), [`d6b2a87da1dbfd065336c80e41cb7c086dc2a340`](https://github.com/medusajs/medusa/commit/d6b2a87da1dbfd065336c80e41cb7c086dc2a340), [`c2fc62507a54f0ab73367d4369c783bbbdccf022`](https://github.com/medusajs/medusa/commit/c2fc62507a54f0ab73367d4369c783bbbdccf022), [`8f97e3f3710a2bae662415dac7098e1c6e60c3c9`](https://github.com/medusajs/medusa/commit/8f97e3f3710a2bae662415dac7098e1c6e60c3c9)]:
  - @medusajs/ui@4.2.0
  - @medusajs/js-sdk@2.18.0
  - @medusajs/admin-shared@2.18.0
  - @medusajs/icons@2.18.0

## 2.17.2

### Patch Changes

- [#14426](https://github.com/medusajs/medusa/pull/14426) [`697fde7d4610a44b01a7c21711edacb46e7de856`](https://github.com/medusajs/medusa/commit/697fde7d4610a44b01a7c21711edacb46e7de856) Thanks [@bqst](https://github.com/bqst)! - feat(dashboard): add dynamic document titles for browser tabs

- [#15683](https://github.com/medusajs/medusa/pull/15683) [`de58ec503bcd82aae3fe576f9a404c36e2525f4c`](https://github.com/medusajs/medusa/commit/de58ec503bcd82aae3fe576f9a404c36e2525f4c) Thanks [@Floofy6](https://github.com/Floofy6)! - chore: add package bugs metadata

- [#15085](https://github.com/medusajs/medusa/pull/15085) [`b50a9dbaf3eeb29753fa28afbc1b529c44ec5a51`](https://github.com/medusajs/medusa/commit/b50a9dbaf3eeb29753fa28afbc1b529c44ec5a51) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(payment,payment-stripe,core-flows,medusa,dashboard,js-sdk,utils,types): introduce async payment methods support

- [#15258](https://github.com/medusajs/medusa/pull/15258) [`1eb56d1111c10cbd33da578e2c45da8b21cb93d7`](https://github.com/medusajs/medusa/commit/1eb56d1111c10cbd33da578e2c45da8b21cb93d7) Thanks [@laaibaQasim](https://github.com/laaibaQasim)! - feat(dashboard): Add quantity-based pricing support for price lists

- [#15721](https://github.com/medusajs/medusa/pull/15721) [`7686adc8637b41879c4551ca422829ad2d63d6a9`](https://github.com/medusajs/medusa/commit/7686adc8637b41879c4551ca422829ad2d63d6a9) Thanks [@leobenzol](https://github.com/leobenzol)! - feat: drag&drop LayoutComposer, settings db persistence

- [#15862](https://github.com/medusajs/medusa/pull/15862) [`9e47b94b5fb9777b06f099d270bcb95df99c3214`](https://github.com/medusajs/medusa/commit/9e47b94b5fb9777b06f099d270bcb95df99c3214) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(admin-shared,dashboard): use layout composer in Topbar, Sidebar and settings Sidebar

- [#15881](https://github.com/medusajs/medusa/pull/15881) [`92559c67035a98f5edb5159ae9da678e19edf709`](https://github.com/medusajs/medusa/commit/92559c67035a98f5edb5159ae9da678e19edf709) Thanks [@weknowyourgame](https://github.com/weknowyourgame)! - fix(dashboard): make product option and product option value translatable

- [#15861](https://github.com/medusajs/medusa/pull/15861) [`f79afaaecdd5aaa84b31ddcdea14a43692e33eff`](https://github.com/medusajs/medusa/commit/f79afaaecdd5aaa84b31ddcdea14a43692e33eff) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(admin-shared,dashboard): apply new LayoutComposer approach across the admin dashboard

- Updated dependencies [[`de58ec503bcd82aae3fe576f9a404c36e2525f4c`](https://github.com/medusajs/medusa/commit/de58ec503bcd82aae3fe576f9a404c36e2525f4c), [`b50a9dbaf3eeb29753fa28afbc1b529c44ec5a51`](https://github.com/medusajs/medusa/commit/b50a9dbaf3eeb29753fa28afbc1b529c44ec5a51), [`7686adc8637b41879c4551ca422829ad2d63d6a9`](https://github.com/medusajs/medusa/commit/7686adc8637b41879c4551ca422829ad2d63d6a9), [`9e47b94b5fb9777b06f099d270bcb95df99c3214`](https://github.com/medusajs/medusa/commit/9e47b94b5fb9777b06f099d270bcb95df99c3214), [`f79afaaecdd5aaa84b31ddcdea14a43692e33eff`](https://github.com/medusajs/medusa/commit/f79afaaecdd5aaa84b31ddcdea14a43692e33eff)]:
  - @medusajs/admin-shared@2.17.2
  - @medusajs/icons@2.17.2
  - @medusajs/js-sdk@2.17.2
  - @medusajs/ui@4.1.19

## 2.17.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/js-sdk@2.17.1
  - @medusajs/admin-shared@2.17.1
  - @medusajs/icons@2.17.1
  - @medusajs/ui@4.1.18

## 2.17.0

### Minor Changes

- [#13817](https://github.com/medusajs/medusa/pull/13817) [`6eff86709de4dddc359f35fa84a2462fed85b753`](https://github.com/medusajs/medusa/commit/6eff86709de4dddc359f35fa84a2462fed85b753) Thanks [@willbouch](https://github.com/willbouch)! - feat(dashboard,admin-shared): product option redesign (client-side)

- [#13817](https://github.com/medusajs/medusa/pull/13817) [`6eff86709de4dddc359f35fa84a2462fed85b753`](https://github.com/medusajs/medusa/commit/6eff86709de4dddc359f35fa84a2462fed85b753) Thanks [@willbouch](https://github.com/willbouch)! - feat(): allow linking a subset of an option's values to the product

### Patch Changes

- [#15791](https://github.com/medusajs/medusa/pull/15791) [`c11326f633e667c8bc9d33ad2cf2d84b7a9f8935`](https://github.com/medusajs/medusa/commit/c11326f633e667c8bc9d33ad2cf2d84b7a9f8935) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): allow already registered actor to accept admin invite

- [#13817](https://github.com/medusajs/medusa/pull/13817) [`6eff86709de4dddc359f35fa84a2462fed85b753`](https://github.com/medusajs/medusa/commit/6eff86709de4dddc359f35fa84a2462fed85b753) Thanks [@willbouch](https://github.com/willbouch)! - feat(admin-shared,dashboard,core-flows,product,js-sdk,types,medusa): rework product option values views and add dedicated endpoints

- [#15750](https://github.com/medusajs/medusa/pull/15750) [`213455d6c62aa005723c8d438c0cf2797b9c3743`](https://github.com/medusajs/medusa/commit/213455d6c62aa005723c8d438c0cf2797b9c3743) Thanks [@merkelis-p](https://github.com/merkelis-p)! - Fix Rules of Hooks violation in the admin sidebar `NavItem`. `useTranslation`
  was called inside `items.map()` (suppressed with an
  `eslint-disable react-hooks/rules-of-hooks`), so the number of hooks rendered by
  `NavItem` varied with the sub-item list length and the dashboard crashed with
  "Rendered more hooks than during the previous render" whenever the menu changed
  at runtime. The mapped row is extracted into a `NavItemSubItem` component that
  owns its own `useTranslation` call.

- [#15735](https://github.com/medusajs/medusa/pull/15735) [`b3386a5645343fcd31577899fca031ad9ae1bdd1`](https://github.com/medusajs/medusa/commit/b3386a5645343fcd31577899fca031ad9ae1bdd1) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard,js-sdk): exclude unnecessary relations from variants mutation responses in dashboard

- [#15751](https://github.com/medusajs/medusa/pull/15751) [`f266d9808a36a8e28da4d7781b5e46c4b52522ef`](https://github.com/medusajs/medusa/commit/f266d9808a36a8e28da4d7781b5e46c4b52522ef) Thanks [@merkelis-p](https://github.com/merkelis-p)! - Fix a Rules of Hooks violation in `UserLink`'s `By` component: `useUser` and
  `useCustomer` were called after an early `return null` (suppressed with
  `eslint-disable react-hooks/rules-of-hooks`), so the hook count could change
  between renders of the same instance. The hooks now run unconditionally before
  the early return — the existing `{ enabled }` flags already prevent fetching for
  the branch that does not apply, so behaviour is unchanged.
- Updated dependencies [[`6eff86709de4dddc359f35fa84a2462fed85b753`](https://github.com/medusajs/medusa/commit/6eff86709de4dddc359f35fa84a2462fed85b753), [`b3386a5645343fcd31577899fca031ad9ae1bdd1`](https://github.com/medusajs/medusa/commit/b3386a5645343fcd31577899fca031ad9ae1bdd1), [`6eff86709de4dddc359f35fa84a2462fed85b753`](https://github.com/medusajs/medusa/commit/6eff86709de4dddc359f35fa84a2462fed85b753), [`6eff86709de4dddc359f35fa84a2462fed85b753`](https://github.com/medusajs/medusa/commit/6eff86709de4dddc359f35fa84a2462fed85b753)]:
  - @medusajs/admin-shared@2.17.0
  - @medusajs/js-sdk@2.17.0
  - @medusajs/icons@2.17.0
  - @medusajs/ui@4.1.17

## 2.16.0

### Patch Changes

- [#15478](https://github.com/medusajs/medusa/pull/15478) [`f2e576f895ae6579dfa4e29b75d8a0a9c9cf9326`](https://github.com/medusajs/medusa/commit/f2e576f895ae6579dfa4e29b75d8a0a9c9cf9326) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(admin-shared,dashboard,draft-order,loyalty): LayoutComposer, injection zones for plugins

- [#13268](https://github.com/medusajs/medusa/pull/13268) [`96dc7727d6f8c2fe5f8a5f47b1dc4c5914d7cc1b`](https://github.com/medusajs/medusa/commit/96dc7727d6f8c2fe5f8a5f47b1dc4c5914d7cc1b) Thanks [@radeknapora](https://github.com/radeknapora)! - fix(dashboard): enforce locale-specific plural forms in translations

- [#15733](https://github.com/medusajs/medusa/pull/15733) [`dcfb81436439080f682f739173f9430d0527a36f`](https://github.com/medusajs/medusa/commit/dcfb81436439080f682f739173f9430d0527a36f) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): feature flag rbac sidebar entries

- [#15704](https://github.com/medusajs/medusa/pull/15704) [`db6f79def971d2717dc30d833b4dbb923b250e0b`](https://github.com/medusajs/medusa/commit/db6f79def971d2717dc30d833b4dbb923b250e0b) Thanks [@Tusharkhadde](https://github.com/Tusharkhadde)! - fix(dashboard): prevent URL param collision breaking pagination in price list add products modal

- [#15590](https://github.com/medusajs/medusa/pull/15590) [`088b2ba826736761a19e2d00c1f14f59336d4918`](https://github.com/medusajs/medusa/commit/088b2ba826736761a19e2d00c1f14f59336d4918) Thanks [@leobenzol](https://github.com/leobenzol)! - chore(dashboard): cleanup build, export components and hooks

- [#15266](https://github.com/medusajs/medusa/pull/15266) [`735e0aa51ef64274257057a59046776af54203f4`](https://github.com/medusajs/medusa/commit/735e0aa51ef64274257057a59046776af54203f4) Thanks [@kzroo](https://github.com/kzroo)! - feat(utils, dashboard, loyalty-plugin): add GMD (Gambian Dalasi) to default currency lists

  Adds a `GMD` entry to the hardcoded currency maps in `packages/core/utils/src/defaults/currencies.ts`, `packages/admin/dashboard/src/lib/data/currencies.ts`, and `packages/plugins/loyalty/src/admin/lib/currencies.ts`. Without it, admin pages that map over `store.supported_currencies` and look each one up — most notably the Regions create/edit form — crash with `TypeError: Cannot read properties of undefined (reading 'code')` when a store has GMD as a supported currency.

- [#15444](https://github.com/medusajs/medusa/pull/15444) [`16894649b020b63ec0c92fe62393ed8c78c331d4`](https://github.com/medusajs/medusa/commit/16894649b020b63ec0c92fe62393ed8c78c331d4) Thanks [@appinteractive](https://github.com/appinteractive)! - fix(dashboard): prevent crash when deleting the last image from product media gallery

- [#15349](https://github.com/medusajs/medusa/pull/15349) [`a4d7db86412bd5a8302ee43d881a9c9534296c6c`](https://github.com/medusajs/medusa/commit/a4d7db86412bd5a8302ee43d881a9c9534296c6c) Thanks [@Metbcy](https://github.com/Metbcy)! - fix(dashboard): fix refund form rounding for sub-cent amounts

- [#15348](https://github.com/medusajs/medusa/pull/15348) [`0cbecc685b06da08e297a853c098cd158978d417`](https://github.com/medusajs/medusa/commit/0cbecc685b06da08e297a853c098cd158978d417) Thanks [@Metbcy](https://github.com/Metbcy)! - fix(dashboard): prevent duplicate items in return create form

- [#15468](https://github.com/medusajs/medusa/pull/15468) [`9f932fc9e586ce13fe7926ffcc388a92facca0cc`](https://github.com/medusajs/medusa/commit/9f932fc9e586ce13fe7926ffcc388a92facca0cc) Thanks [@Ultron03](https://github.com/Ultron03)! - fix(dashboard): preserve zero-amount shipping option prices on re-save

  Falsy checks treated a price of `0` as unset, dropping free-shipping prices from the API payload on subsequent edits. Replaced `!value` with `value === undefined || value === ""` in the create/edit form handlers, fixed the same issue in `buildShippingOptionPriceRules`, and used `??` instead of `||` in the price cell initialisation.

- [#15483](https://github.com/medusajs/medusa/pull/15483) [`964313ffdd69c82f51b50eb76a5ff3ef1fa75d2d`](https://github.com/medusajs/medusa/commit/964313ffdd69c82f51b50eb76a5ff3ef1fa75d2d) Thanks [@aritradhabal](https://github.com/aritradhabal)! - csv accepted mime type to include `application/vnd.ms-excel`

- [#14674](https://github.com/medusajs/medusa/pull/14674) [`06b05343b4158e7bb96f8f0fbd7e6836a1818e44`](https://github.com/medusajs/medusa/commit/06b05343b4158e7bb96f8f0fbd7e6836a1818e44) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard,admin-shared,core-flows,js-sdk,types,medusa,link-modules): RBAC admin dashboard CRUD

- [#15531](https://github.com/medusajs/medusa/pull/15531) [`a4a1dc95a60814fb6b7f8a480c38430dd166987a`](https://github.com/medusajs/medusa/commit/a4a1dc95a60814fb6b7f8a480c38430dd166987a) Thanks [@Tusharkhadde](https://github.com/Tusharkhadde)! - fix(dashboard): fix Copy API Key behavior in secret key created dialog

- [#15642](https://github.com/medusajs/medusa/pull/15642) [`d815e81a1a4977f66d6aebb5abc742ee8780619c`](https://github.com/medusajs/medusa/commit/d815e81a1a4977f66d6aebb5abc742ee8780619c) Thanks [@sradevski](https://github.com/sradevski)! - Update the signature of the sdk register method to either return verification response or a token

- [#15691](https://github.com/medusajs/medusa/pull/15691) [`5c20d034de9a0b32189963f20dd3d8e426f0e67b`](https://github.com/medusajs/medusa/commit/5c20d034de9a0b32189963f20dd3d8e426f0e67b) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(draft-order, dashboard, loyalty-plugin): align react-router-dom version

- [#15634](https://github.com/medusajs/medusa/pull/15634) [`d8ec021f88bfa68a3236ce3e89f634b808228636`](https://github.com/medusajs/medusa/commit/d8ec021f88bfa68a3236ce3e89f634b808228636) Thanks [@PrathamRanka](https://github.com/PrathamRanka)! - fix(dashboard): product organization combobox search and cache invalidation

- [#15571](https://github.com/medusajs/medusa/pull/15571) [`13c5dd22802593f5fb5c0a97076a966704aa56c9`](https://github.com/medusajs/medusa/commit/13c5dd22802593f5fb5c0a97076a966704aa56c9) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard,js-sdk,types,auth): extract MFA and recovery code provider interfaces to types package

- [#15630](https://github.com/medusajs/medusa/pull/15630) [`740132b7576d937b82e913c1ccf4cfabe56777d6`](https://github.com/medusajs/medusa/commit/740132b7576d937b82e913c1ccf4cfabe56777d6) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(create-medusa-app, telemetry, dashboard, medusa): update react-router-dom and uuid packages

- [#15690](https://github.com/medusajs/medusa/pull/15690) [`60d63bd2c0e400f06b985d5275b86c72681e4f62`](https://github.com/medusajs/medusa/commit/60d63bd2c0e400f06b985d5275b86c72681e4f62) Thanks [@Tusharkhadde](https://github.com/Tusharkhadde)! - feat(dashboard,medusa,types): add internal note support to order edits

- [#15486](https://github.com/medusajs/medusa/pull/15486) [`fc92079ac843a5304d37d94663edd3a31e42de73`](https://github.com/medusajs/medusa/commit/fc92079ac843a5304d37d94663edd3a31e42de73) Thanks [@xonaib](https://github.com/xonaib)! - fix(dashboard): use a unique order country table column id

- [#15605](https://github.com/medusajs/medusa/pull/15605) [`af4dc161cf3ca90f68214138212416bc7b54209b`](https://github.com/medusajs/medusa/commit/af4dc161cf3ca90f68214138212416bc7b54209b) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard, medusa): validate http(s) scheme on fulfillment label URLs

- Updated dependencies [[`f2e576f895ae6579dfa4e29b75d8a0a9c9cf9326`](https://github.com/medusajs/medusa/commit/f2e576f895ae6579dfa4e29b75d8a0a9c9cf9326), [`06b05343b4158e7bb96f8f0fbd7e6836a1818e44`](https://github.com/medusajs/medusa/commit/06b05343b4158e7bb96f8f0fbd7e6836a1818e44), [`d815e81a1a4977f66d6aebb5abc742ee8780619c`](https://github.com/medusajs/medusa/commit/d815e81a1a4977f66d6aebb5abc742ee8780619c), [`1344c10503f34e392bd03f733820bcd5a12a2766`](https://github.com/medusajs/medusa/commit/1344c10503f34e392bd03f733820bcd5a12a2766), [`f10e3ab70d2328fcc7202e6539c899cdf1313946`](https://github.com/medusajs/medusa/commit/f10e3ab70d2328fcc7202e6539c899cdf1313946), [`13c5dd22802593f5fb5c0a97076a966704aa56c9`](https://github.com/medusajs/medusa/commit/13c5dd22802593f5fb5c0a97076a966704aa56c9)]:
  - @medusajs/admin-shared@2.16.0
  - @medusajs/js-sdk@2.16.0
  - @medusajs/icons@2.16.0
  - @medusajs/ui@4.1.16

## 2.15.5

### Patch Changes

- [#14593](https://github.com/medusajs/medusa/pull/14593) [`538f98da78ae2d741f1182e6ef315ba8efac6911`](https://github.com/medusajs/medusa/commit/538f98da78ae2d741f1182e6ef315ba8efac6911) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard,framework,rbac,js-sdk,types,utils,medusa): rbac admin dashboard utils

- Updated dependencies [[`ace1822bccbb21afa533665937460140e36aa995`](https://github.com/medusajs/medusa/commit/ace1822bccbb21afa533665937460140e36aa995), [`538f98da78ae2d741f1182e6ef315ba8efac6911`](https://github.com/medusajs/medusa/commit/538f98da78ae2d741f1182e6ef315ba8efac6911)]:
  - @medusajs/js-sdk@2.15.5
  - @medusajs/admin-shared@2.15.5
  - @medusajs/icons@2.15.5
  - @medusajs/ui@4.1.15

## 2.15.4

### Patch Changes

- [#15430](https://github.com/medusajs/medusa/pull/15430) [`8a4a9c5507463dc3db5a4e122e59f80d718564d9`](https://github.com/medusajs/medusa/commit/8a4a9c5507463dc3db5a4e122e59f80d718564d9) Thanks [@shiminshen](https://github.com/shiminshen)! - fix(dashboard): order list fulfillment and payment status badges render with the correct status colors when view_configurations is enabled

- Updated dependencies []:
  - @medusajs/admin-shared@2.15.4
  - @medusajs/js-sdk@2.15.4
  - @medusajs/icons@2.15.4
  - @medusajs/ui@4.1.14

## 2.15.3

### Patch Changes

- [#15417](https://github.com/medusajs/medusa/pull/15417) [`f2def586bb52f37752a3b06e673d69095a2551d8`](https://github.com/medusajs/medusa/commit/f2def586bb52f37752a3b06e673d69095a2551d8) Thanks [@Derekko-web](https://github.com/Derekko-web)! - fix(dashboard): include inventory item query params in detail cache keys

- Updated dependencies [[`ac0a8b63d16518eae7c5370171b76bdf2d8dc2c5`](https://github.com/medusajs/medusa/commit/ac0a8b63d16518eae7c5370171b76bdf2d8dc2c5), [`139d5f9d636dba61cdaec8319358b59f2aef3836`](https://github.com/medusajs/medusa/commit/139d5f9d636dba61cdaec8319358b59f2aef3836), [`18a410c48d9d928de6e63d9577782480c3308e6b`](https://github.com/medusajs/medusa/commit/18a410c48d9d928de6e63d9577782480c3308e6b)]:
  - @medusajs/icons@2.15.3
  - @medusajs/js-sdk@2.15.3
  - @medusajs/ui@4.1.13
  - @medusajs/admin-shared@2.15.3

## 2.15.2

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.15.2
  - @medusajs/js-sdk@2.15.2
  - @medusajs/icons@2.15.2
  - @medusajs/ui@4.1.12

## 2.15.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.15.1
  - @medusajs/js-sdk@2.15.1
  - @medusajs/icons@2.15.1
  - @medusajs/ui@4.1.11

## 2.15.0

### Patch Changes

- [#15164](https://github.com/medusajs/medusa/pull/15164) [`e86b075cb60fe721b256c1a4921892a30c918efd`](https://github.com/medusajs/medusa/commit/e86b075cb60fe721b256c1a4921892a30c918efd) Thanks [@Anexus5919](https://github.com/Anexus5919)! - fix(dashboard): auto-select currency row when its tax-inclusive toggle is enabled

- [#14762](https://github.com/medusajs/medusa/pull/14762) [`34f326d729aa9e1bafd6ef644ccb47621bf2a14e`](https://github.com/medusajs/medusa/commit/34f326d729aa9e1bafd6ef644ccb47621bf2a14e) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(product, dashboard): align product and variant volumetric attributes data types

- [#14853](https://github.com/medusajs/medusa/pull/14853) [`4aa09402d73767b71c276460d64be7d3ce6281ca`](https://github.com/medusajs/medusa/commit/4aa09402d73767b71c276460d64be7d3ce6281ca) Thanks [@biocodersin](https://github.com/biocodersin)! - fix(dashboard): fix incorrect routing for settings entities in admin global search

- [#15286](https://github.com/medusajs/medusa/pull/15286) [`cf84d11241a8857efa6b284e578413e1ce8d47ef`](https://github.com/medusajs/medusa/commit/cf84d11241a8857efa6b284e578413e1ce8d47ef) Thanks [@dugynoo](https://github.com/dugynoo)! - fix(dashboard): refresh Czech (cs) translations

- [#14943](https://github.com/medusajs/medusa/pull/14943) [`deb8872f8bc9dc509e5233549292bcd5c80527d7`](https://github.com/medusajs/medusa/commit/deb8872f8bc9dc509e5233549292bcd5c80527d7) Thanks [@LukasKri](https://github.com/LukasKri)! - feat(dashboard): add copy action for Original translations on translations edit page

- Updated dependencies []:
  - @medusajs/js-sdk@2.15.0
  - @medusajs/admin-shared@2.15.0
  - @medusajs/icons@2.15.0
  - @medusajs/ui@4.1.10

## 2.14.2

### Patch Changes

- [#15224](https://github.com/medusajs/medusa/pull/15224) [`411cacfdfa4db48daf1f6d38eecda04031351d5a`](https://github.com/medusajs/medusa/commit/411cacfdfa4db48daf1f6d38eecda04031351d5a) Thanks [@shahednasser](https://github.com/shahednasser)! - chore(dashboard): fix type and lint errors

- [#15238](https://github.com/medusajs/medusa/pull/15238) [`d29b9a1d80580d4b5dce926387c465260936e5ec`](https://github.com/medusajs/medusa/commit/d29b9a1d80580d4b5dce926387c465260936e5ec) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(pricing,medusa,dashboard,types): add metadata support for price lists

- [#15208](https://github.com/medusajs/medusa/pull/15208) [`ab8416d2de6eb043013d7cfbe78bb31449baf3cd`](https://github.com/medusajs/medusa/commit/ab8416d2de6eb043013d7cfbe78bb31449baf3cd) Thanks [@mvanhorn](https://github.com/mvanhorn)! - fix(dashboard): price-list create page no longer crashes — `PricingDetailsSchema` now picks the existing `rules` field from `PricingCreateSchema` instead of the unrecognized `customer_group_ids` key

- [#15232](https://github.com/medusajs/medusa/pull/15232) [`a3cdc47038d101b94d077fc67d18b2c0643b69b0`](https://github.com/medusajs/medusa/commit/a3cdc47038d101b94d077fc67d18b2c0643b69b0) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): fix type import targeting framework instead of types

- [#14012](https://github.com/medusajs/medusa/pull/14012) [`a1a8c5044b8b4fddb6968579c8ceb6263c12b02c`](https://github.com/medusajs/medusa/commit/a1a8c5044b8b4fddb6968579c8ceb6263c12b02c) Thanks [@bqst](https://github.com/bqst)! - fix(dashboard): allow clearing optional collection, type, and country fields

- [#15201](https://github.com/medusajs/medusa/pull/15201) [`8d8a1e709a5e889dd2d2b0a895decdedbfc81595`](https://github.com/medusajs/medusa/commit/8d8a1e709a5e889dd2d2b0a895decdedbfc81595) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): compute selected value for eq operator in promo rule value form

- [#15228](https://github.com/medusajs/medusa/pull/15228) [`e434f5f117d8a19752ff50b2f1a49a6af7164df1`](https://github.com/medusajs/medusa/commit/e434f5f117d8a19752ff50b2f1a49a6af7164df1) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard,region): fix currency code unset when updating region

- Updated dependencies [[`aa407641ce6ddcd2e27352315b0f7b911a2c0acf`](https://github.com/medusajs/medusa/commit/aa407641ce6ddcd2e27352315b0f7b911a2c0acf), [`243e88510cd7bb4187169ee383519a9be7594854`](https://github.com/medusajs/medusa/commit/243e88510cd7bb4187169ee383519a9be7594854)]:
  - @medusajs/js-sdk@2.14.2
  - @medusajs/admin-shared@2.14.2
  - @medusajs/icons@2.14.2
  - @medusajs/ui@4.1.9

## 2.14.1

### Patch Changes

- [#15194](https://github.com/medusajs/medusa/pull/15194) [`8797afff772b7bf8d86a1e689ef1285e51a92576`](https://github.com/medusajs/medusa/commit/8797afff772b7bf8d86a1e689ef1285e51a92576) Thanks [@ornakash](https://github.com/ornakash)! - fix(dashboard): use two-arg z.record in add-currencies and translations forms for Zod v4 compatibility

- Updated dependencies []:
  - @medusajs/admin-shared@2.14.1
  - @medusajs/js-sdk@2.14.1
  - @medusajs/icons@2.14.1
  - @medusajs/ui@4.1.8

## 2.14.0

### Patch Changes

- [#14309](https://github.com/medusajs/medusa/pull/14309) [`843dbfe7c8f27b732486c7a8da7b6d63f2fdf967`](https://github.com/medusajs/medusa/commit/843dbfe7c8f27b732486c7a8da7b6d63f2fdf967) Thanks [@adrien2p](https://github.com/adrien2p)! - chore(): upgrade zod to latest

- [`22077f13bd4f0161697e8e9cc4b54004387778a7`](undefined) - fix(admin): handle null sales channel references in product list and detail views

- [`bfe70fe540b8f3756e9e78e479b637a86d097a45`](undefined) - fix(dashboard): migrate return reasons list to new DataTable component

- [`e5ad0c2302f644ee8edfadeae1c6e604ba3f437c`](undefined) - fix(dashboard): fix shadowed variable in variant media filters

- [#15025](https://github.com/medusajs/medusa/pull/15025) [`2ae3978edb454efb0b647889071bd2b8349299f0`](https://github.com/medusajs/medusa/commit/2ae3978edb454efb0b647889071bd2b8349299f0) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,types): add metadata form to Stock Location

- Updated dependencies [[`8d4724c4a1ea2e3e731d47a941600d41ab45816f`](https://github.com/medusajs/medusa/commit/8d4724c4a1ea2e3e731d47a941600d41ab45816f), [`6b5b045dcf8963c978767ec5ce7e03b82d59e105`](https://github.com/medusajs/medusa/commit/6b5b045dcf8963c978767ec5ce7e03b82d59e105), [`9757a6a8d19b3e819c43ae5a29f35c65fdce9c34`](https://github.com/medusajs/medusa/commit/9757a6a8d19b3e819c43ae5a29f35c65fdce9c34)]:
  - @medusajs/js-sdk@2.14.0
  - @medusajs/icons@2.14.0
  - @medusajs/ui@4.1.7
  - @medusajs/admin-shared@2.14.0

## 2.13.6

### Patch Changes

- [#14935](https://github.com/medusajs/medusa/pull/14935) [`5b655f6d7c24323bd84dc1b684938725873a33ac`](https://github.com/medusajs/medusa/commit/5b655f6d7c24323bd84dc1b684938725873a33ac) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,medusa,types): improve order timeline UI

- Updated dependencies []:
  - @medusajs/js-sdk@2.13.6
  - @medusajs/admin-shared@2.13.6
  - @medusajs/icons@2.13.6
  - @medusajs/ui@4.1.6

## 2.13.5

### Patch Changes

- [#14837](https://github.com/medusajs/medusa/pull/14837) [`150e25c1e969ea2e0b00faa5d9a0eae8c49e76d0`](https://github.com/medusajs/medusa/commit/150e25c1e969ea2e0b00faa5d9a0eae8c49e76d0) Thanks [@bittoby](https://github.com/bittoby)! - fix: replace hardcoded fulfillment status strings with i18n translation keys in order detail page

- [#14914](https://github.com/medusajs/medusa/pull/14914) [`0324e4f6254866bfac56b4a6b4938df8bef5412c`](https://github.com/medusajs/medusa/commit/0324e4f6254866bfac56b4a6b4938df8bef5412c) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): handle single-line errors (without file details)

- [#14931](https://github.com/medusajs/medusa/pull/14931) [`c97973e60e7a8e3961d79f483b9ef46aee8568ca`](https://github.com/medusajs/medusa/commit/c97973e60e7a8e3961d79f483b9ef46aee8568ca) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): use product default fields on Admin dashboard exports

- [#14898](https://github.com/medusajs/medusa/pull/14898) [`991e61fbda7d6096e2ce1b4f713cf55aee2e9404`](https://github.com/medusajs/medusa/commit/991e61fbda7d6096e2ce1b4f713cf55aee2e9404) Thanks [@sradevski](https://github.com/sradevski)! - Improved filtering support for workflow executions

- Updated dependencies []:
  - @medusajs/admin-shared@2.13.5
  - @medusajs/js-sdk@2.13.5
  - @medusajs/icons@2.13.5
  - @medusajs/ui@4.1.5

## 2.13.4

### Patch Changes

- [#14875](https://github.com/medusajs/medusa/pull/14875) [`fc80b23c73fa856f753a3cfa469bb4081d0f61ca`](https://github.com/medusajs/medusa/commit/fc80b23c73fa856f753a3cfa469bb4081d0f61ca) Thanks [@shahednasser](https://github.com/shahednasser)! - feat(dashboard): show error details in development mode

- [#14842](https://github.com/medusajs/medusa/pull/14842) [`d07f70750362e6c78298aba673de4c9db96d3ad6`](https://github.com/medusajs/medusa/commit/d07f70750362e6c78298aba673de4c9db96d3ad6) Thanks [@fPolic](https://github.com/fPolic)! - feat(core-flows,dashboard): carry over promotions flag on claims

- Updated dependencies [[`4efa4a6d8f10d1864156b575c7d867048deb6e93`](https://github.com/medusajs/medusa/commit/4efa4a6d8f10d1864156b575c7d867048deb6e93)]:
  - @medusajs/ui@4.1.4
  - @medusajs/admin-shared@2.13.4
  - @medusajs/js-sdk@2.13.4
  - @medusajs/icons@2.13.4

## 2.13.3

### Patch Changes

- Updated dependencies []:
  - @medusajs/js-sdk@2.13.3
  - @medusajs/admin-shared@2.13.3
  - @medusajs/icons@2.13.3
  - @medusajs/ui@4.1.3

## 2.13.2

### Patch Changes

- [#14720](https://github.com/medusajs/medusa/pull/14720) [`f37f029799cad7ee0337aeab625df5e272de2363`](https://github.com/medusajs/medusa/commit/f37f029799cad7ee0337aeab625df5e272de2363) Thanks [@arjusmoon860](https://github.com/arjusmoon860)! - feat(dashboard, admin-bundler, utils, types): add configurable maximum file upload size

- [#14146](https://github.com/medusajs/medusa/pull/14146) [`d2ce360875bafc3fc0c367384b9b631e77130726`](https://github.com/medusajs/medusa/commit/d2ce360875bafc3fc0c367384b9b631e77130726) Thanks [@adevinwild](https://github.com/adevinwild)! - Introduce filtering orders by total price on the API and Admin UI

- [#14523](https://github.com/medusajs/medusa/pull/14523) [`c1cc9a71507ec51ba5bdfecf8243d3e355c03fdc`](https://github.com/medusajs/medusa/commit/c1cc9a71507ec51ba5bdfecf8243d3e355c03fdc) Thanks [@bqst](https://github.com/bqst)! - fix(dashboard): handle undefined payment_collections in order table calculations

- [#14631](https://github.com/medusajs/medusa/pull/14631) [`337a7bbea3b7b0d677077f939d56afc5c3b01c22`](https://github.com/medusajs/medusa/commit/337a7bbea3b7b0d677077f939d56afc5c3b01c22) Thanks [@marlinjai](https://github.com/marlinjai)! - fix(dashboard): pass product ID explicitly to edit option form

  The edit product option form was using `option.product_id` which is undefined when options are fetched as part of a product response. Now passes the product ID from the parent component via props.

- [#14461](https://github.com/medusajs/medusa/pull/14461) [`b87899f1121c8577757dc96236869b19f68f51f3`](https://github.com/medusajs/medusa/commit/b87899f1121c8577757dc96236869b19f68f51f3) Thanks [@chuxi](https://github.com/chuxi)! - fix(dashboard): settingsRoutes from multiple plugins only show the first one

  Previously, when multiple plugins registered settings routes, only the first plugin's routes were displayed. This fix uses `flatMap` to properly merge all settings routes from all plugins.

- [#14273](https://github.com/medusajs/medusa/pull/14273) [`bc36968049412fcec515c4141cd911a5bfb51283`](https://github.com/medusajs/medusa/commit/bc36968049412fcec515c4141cd911a5bfb51283) Thanks [@docloulou](https://github.com/docloulou)! - fix(dashboard): Initialize complete price structure for variants in price list edit

- [#14568](https://github.com/medusajs/medusa/pull/14568) [`a74623de7d545205da7340ede6286853c1bcfb2d`](https://github.com/medusajs/medusa/commit/a74623de7d545205da7340ede6286853c1bcfb2d) Thanks [@iharshyadav](https://github.com/iharshyadav)! - fix(dashboard): Use start-[68px] for RTL table sticky cells.

- [#14619](https://github.com/medusajs/medusa/pull/14619) [`08f79d7403d7f2311ee93753f2f870658b951d7b`](https://github.com/medusajs/medusa/commit/08f79d7403d7f2311ee93753f2f870658b951d7b) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): fix toggeable number cell set value

- [#14620](https://github.com/medusajs/medusa/pull/14620) [`4c4d2a533c8fe11ec8bf7e0d4f7a8b4888305137`](https://github.com/medusajs/medusa/commit/4c4d2a533c8fe11ec8bf7e0d4f7a8b4888305137) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): fix view configurations order filters

- [#14677](https://github.com/medusajs/medusa/pull/14677) [`19fdb0cf2ce9f444d80149208b2fa1d4e3e7c17c`](https://github.com/medusajs/medusa/commit/19fdb0cf2ce9f444d80149208b2fa1d4e3e7c17c) Thanks [@webgodo](https://github.com/webgodo)! - fix(admin): use is_tax_inclusive as column id in store add-currencies form

- [#14780](https://github.com/medusajs/medusa/pull/14780) [`a4c420e75cbed3e5f618849d2622045982377c96`](https://github.com/medusajs/medusa/commit/a4c420e75cbed3e5f618849d2622045982377c96) Thanks [@mokivan](https://github.com/mokivan)! - chore(dashboard): Add i18n support for promotion template titles and descriptions

- [#14118](https://github.com/medusajs/medusa/pull/14118) [`da1aa3df16735460bb584be815ea27d2436942ae`](https://github.com/medusajs/medusa/commit/da1aa3df16735460bb584be815ea27d2436942ae) Thanks [@adevinwild](https://github.com/adevinwild)! - Fix DataTable row click to always prepend **BASE** (or "/") to row URLs when opening new tabs or windows.

- Updated dependencies [[`63e50fd6a4430dbb7737d1223818f8d27bb3d53b`](https://github.com/medusajs/medusa/commit/63e50fd6a4430dbb7737d1223818f8d27bb3d53b), [`873571a7c9471a28732ac7fad70ff66c28571a0e`](https://github.com/medusajs/medusa/commit/873571a7c9471a28732ac7fad70ff66c28571a0e), [`6e994dcd6559ece5e79cb5375965f69c640d56b1`](https://github.com/medusajs/medusa/commit/6e994dcd6559ece5e79cb5375965f69c640d56b1)]:
  - @medusajs/ui@4.1.2
  - @medusajs/icons@2.13.2
  - @medusajs/js-sdk@2.13.2
  - @medusajs/admin-shared@2.13.2

## 2.13.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.13.1
  - @medusajs/js-sdk@2.13.1
  - @medusajs/icons@2.13.1
  - @medusajs/ui@4.1.1

## 2.13.0

### Minor Changes

- [`a31e72c31c5235240cead2d04e39e5927688eec7`](https://github.com/medusajs/medusa/commit/a31e72c31c5235240cead2d04e39e5927688eec7) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore: Minor bump

### Patch Changes

- Updated dependencies [[`a31e72c31c5235240cead2d04e39e5927688eec7`](https://github.com/medusajs/medusa/commit/a31e72c31c5235240cead2d04e39e5927688eec7)]:
  - @medusajs/admin-shared@2.13.0
  - @medusajs/js-sdk@2.13.0
  - @medusajs/icons@2.13.0
  - @medusajs/ui@4.1.0

## 2.12.6

### Patch Changes

- [#14541](https://github.com/medusajs/medusa/pull/14541) [`a9b5797e2de093e26286808876262b724e26671a`](https://github.com/medusajs/medusa/commit/a9b5797e2de093e26286808876262b724e26671a) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,translation,js-sdk,medusa,types): Translation settings management UI

- [#14601](https://github.com/medusajs/medusa/pull/14601) [`c6067ab3d79571097134b69329b7e605d7108346`](https://github.com/medusajs/medusa/commit/c6067ab3d79571097134b69329b7e605d7108346) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): translations settings ui styles alignment

- [#14488](https://github.com/medusajs/medusa/pull/14488) [`19f274523cda2cf13fc9194d72b9d8a71aba264c`](https://github.com/medusajs/medusa/commit/19f274523cda2cf13fc9194d72b9d8a71aba264c) Thanks [@peterlgh7](https://github.com/peterlgh7)! - add cloud auto-login

- [#14549](https://github.com/medusajs/medusa/pull/14549) [`c5b919850cf4a133686606bbff66b2bc6d6d3ae0`](https://github.com/medusajs/medusa/commit/c5b919850cf4a133686606bbff66b2bc6d6d3ae0) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): filter feed channel notifications in admin dashboard

- [#14560](https://github.com/medusajs/medusa/pull/14560) [`31dc33103620a808a6ded8ce1d5532c27d9daa1e`](https://github.com/medusajs/medusa/commit/31dc33103620a808a6ded8ce1d5532c27d9daa1e) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - chore(dashboard): polish translations for refund reasons domain

- [#14586](https://github.com/medusajs/medusa/pull/14586) [`3751b10337c056c3a61a4726046ebf4c31a3530b`](https://github.com/medusajs/medusa/commit/3751b10337c056c3a61a4726046ebf4c31a3530b) Thanks [@fPolic](https://github.com/fPolic)! - chore: bump RR minor version

- Updated dependencies [[`a9b5797e2de093e26286808876262b724e26671a`](https://github.com/medusajs/medusa/commit/a9b5797e2de093e26286808876262b724e26671a)]:
  - @medusajs/js-sdk@2.12.6
  - @medusajs/admin-shared@2.12.6
  - @medusajs/icons@2.12.6
  - @medusajs/ui@4.0.34

## 2.12.5

### Patch Changes

- Updated dependencies []:
  - @medusajs/js-sdk@2.12.5
  - @medusajs/admin-shared@2.12.5
  - @medusajs/icons@2.12.5
  - @medusajs/ui@4.0.33

## 2.12.4

### Patch Changes

- [#14369](https://github.com/medusajs/medusa/pull/14369) [`d06729d0d14d7f657a2cdeb958dd7ac6d3c6f199`](https://github.com/medusajs/medusa/commit/d06729d0d14d7f657a2cdeb958dd7ac6d3c6f199) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): form reset for across allocation

- [#14394](https://github.com/medusajs/medusa/pull/14394) [`caa561badf960c076b4f564dadbbbb9e36d00a18`](https://github.com/medusajs/medusa/commit/caa561badf960c076b4f564dadbbbb9e36d00a18) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): Add first and last name inputs to update order shipping and billing address forms

- [#14355](https://github.com/medusajs/medusa/pull/14355) [`b21a599d118f126e64d2993d46ba60f4a4e94545`](https://github.com/medusajs/medusa/commit/b21a599d118f126e64d2993d46ba60f4a4e94545) Thanks [@adrien2p](https://github.com/adrien2p)! - feat(): Translation settings + user configuration + js/admin

- [#14453](https://github.com/medusajs/medusa/pull/14453) [`d9bc2767c1dd099844c54c3ef49d64e4135c117d`](https://github.com/medusajs/medusa/commit/d9bc2767c1dd099844c54c3ef49d64e4135c117d) Thanks [@adrien2p](https://github.com/adrien2p)! - feat(translation): Update wording in translation list for translation…

- [#14330](https://github.com/medusajs/medusa/pull/14330) [`9f8da1e2e07ae1424e38b8bc61be465558e6980b`](https://github.com/medusajs/medusa/commit/9f8da1e2e07ae1424e38b8bc61be465558e6980b) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): Remove unused translation property

- [#14464](https://github.com/medusajs/medusa/pull/14464) [`d54589751c7f929c173c500344ce5689b8a5dc15`](https://github.com/medusajs/medusa/commit/d54589751c7f929c173c500344ce5689b8a5dc15) Thanks [@adrien2p](https://github.com/adrien2p)! - feat(translation): Improve translation alert in empty languages state

- [#14451](https://github.com/medusajs/medusa/pull/14451) [`0490a1c67fb6abd80b49a926c41c1f22eb759493`](https://github.com/medusajs/medusa/commit/0490a1c67fb6abd80b49a926c41c1f22eb759493) Thanks [@adrien2p](https://github.com/adrien2p)! - feat(translation): Order translastable entities ordered alphabetically

- [#14413](https://github.com/medusajs/medusa/pull/14413) [`4ac7b72d10e1046100d6ad92c686e846e9635e77`](https://github.com/medusajs/medusa/commit/4ac7b72d10e1046100d6ad92c686e846e9635e77) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(dashboard): fix customer details page crashing when their order is refunded

- [#14400](https://github.com/medusajs/medusa/pull/14400) [`242f1d7d7f96ec27f3d2c9aafa8324f2ee9b28fd`](https://github.com/medusajs/medusa/commit/242f1d7d7f96ec27f3d2c9aafa8324f2ee9b28fd) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard,draft-order): Remove hardcoded strings and replace with translations in draft orders list page

- Updated dependencies [[`ab7b04dbc9acfbad11bfaf66276a78ce57d34357`](https://github.com/medusajs/medusa/commit/ab7b04dbc9acfbad11bfaf66276a78ce57d34357), [`b21a599d118f126e64d2993d46ba60f4a4e94545`](https://github.com/medusajs/medusa/commit/b21a599d118f126e64d2993d46ba60f4a4e94545), [`d54589751c7f929c173c500344ce5689b8a5dc15`](https://github.com/medusajs/medusa/commit/d54589751c7f929c173c500344ce5689b8a5dc15)]:
  - @medusajs/js-sdk@2.12.4
  - @medusajs/ui@4.0.32
  - @medusajs/admin-shared@2.12.4
  - @medusajs/icons@2.12.4

## 2.12.3

### Patch Changes

- [#14300](https://github.com/medusajs/medusa/pull/14300) [`8964a03fa1b9e6a4c443bf5b21d65d41a8441d29`](https://github.com/medusajs/medusa/commit/8964a03fa1b9e6a4c443bf5b21d65d41a8441d29) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - chore(): Remove default_locale from StoreLocale

- [#14138](https://github.com/medusajs/medusa/pull/14138) [`70929ecac3e5610d90d47a40a517eac3cf3173a4`](https://github.com/medusajs/medusa/commit/70929ecac3e5610d90d47a40a517eac3cf3173a4) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard,medusa,types): improve performance for price list prices retrieval

- [#14045](https://github.com/medusajs/medusa/pull/14045) [`b5edbb994084b6095ee523e018b835f19e73df3a`](https://github.com/medusajs/medusa/commit/b5edbb994084b6095ee523e018b835f19e73df3a) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(pricing,dashboard): update min_quantity/max_quantity to decimal in price model

- Updated dependencies [[`665b80adb1f0ca2205307c0cc5294ad1d3b3ea58`](https://github.com/medusajs/medusa/commit/665b80adb1f0ca2205307c0cc5294ad1d3b3ea58), [`a43eb11d6565d19e82cf2b06e262ab509214b3d4`](https://github.com/medusajs/medusa/commit/a43eb11d6565d19e82cf2b06e262ab509214b3d4), [`accb778039a52fae8eefbada77044c527b136114`](https://github.com/medusajs/medusa/commit/accb778039a52fae8eefbada77044c527b136114), [`191e647eec8755f9680033077d164febefa976df`](https://github.com/medusajs/medusa/commit/191e647eec8755f9680033077d164febefa976df), [`c8a7122ba918751b215dc0b19cf9b09b2c011ab8`](https://github.com/medusajs/medusa/commit/c8a7122ba918751b215dc0b19cf9b09b2c011ab8)]:
  - @medusajs/js-sdk@2.12.3
  - @medusajs/icons@2.12.3
  - @medusajs/ui@4.0.31
  - @medusajs/admin-shared@2.12.3

## 2.12.2

### Patch Changes

- [#14221](https://github.com/medusajs/medusa/pull/14221) [`6176f93ac5ad403dd5fb733d6d22632747ccfca3`](https://github.com/medusajs/medusa/commit/6176f93ac5ad403dd5fb733d6d22632747ccfca3) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard, order): summary pending diff calculation on preview

- [#14077](https://github.com/medusajs/medusa/pull/14077) [`008f5bb47df3322fc678d16e80fa62e991bbc8f1`](https://github.com/medusajs/medusa/commit/008f5bb47df3322fc678d16e80fa62e991bbc8f1) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): Improve fully refunded order details

- [#14232](https://github.com/medusajs/medusa/pull/14232) [`b53d63d6c86f0aee1d5601b680e6cca7fd5c31a7`](https://github.com/medusajs/medusa/commit/b53d63d6c86f0aee1d5601b680e6cca7fd5c31a7) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): pass prefix to useDataTable to fix product list not paginating

- [#14175](https://github.com/medusajs/medusa/pull/14175) [`9e4d2df72fe9d50188e56670a96f79dace45d1ae`](https://github.com/medusajs/medusa/commit/9e4d2df72fe9d50188e56670a96f79dace45d1ae) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): avoid unnecessary product relations to be returned by default

- [#14215](https://github.com/medusajs/medusa/pull/14215) [`3e3e6c37bd325cd78370aa4783666117ea665bb8`](https://github.com/medusajs/medusa/commit/3e3e6c37bd325cd78370aa4783666117ea665bb8) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): show correct color indicators for payment and fulfillment status columns for `view_configuration` feature flag

- Updated dependencies []:
  - @medusajs/js-sdk@2.12.2
  - @medusajs/admin-shared@2.12.2
  - @medusajs/icons@2.12.2
  - @medusajs/ui@4.0.30

## 2.12.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.12.1
  - @medusajs/js-sdk@2.12.1
  - @medusajs/icons@2.12.1
  - @medusajs/ui@4.0.29

## 2.12.0

### Patch Changes

- [#14021](https://github.com/medusajs/medusa/pull/14021) [`2b6c39535f1157a1c0432b64dd93132d88a6280b`](https://github.com/medusajs/medusa/commit/2b6c39535f1157a1c0432b64dd93132d88a6280b) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(dashboard): include product material in product general section

- [#14121](https://github.com/medusajs/medusa/pull/14121) [`1e761345be9fd179b03682b8291158147485135d`](https://github.com/medusajs/medusa/commit/1e761345be9fd179b03682b8291158147485135d) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard): show promo tooltip on edit flows

- [#14041](https://github.com/medusajs/medusa/pull/14041) [`657a16c4622d1c075e9e40cb9babbf15f04a3aa7`](https://github.com/medusajs/medusa/commit/657a16c4622d1c075e9e40cb9babbf15f04a3aa7) Thanks [@adrien2p](https://github.com/adrien2p)! - chore(): Remove lodash.set entirely

- [#13843](https://github.com/medusajs/medusa/pull/13843) [`3852efbcfffbfd10b7f7cae7d1a15de2a5f3afee`](https://github.com/medusajs/medusa/commit/3852efbcfffbfd10b7f7cae7d1a15de2a5f3afee) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(admin-\*,dashboard): i18n labels for menu item extensions

- [#13991](https://github.com/medusajs/medusa/pull/13991) [`5a96bb7da463280a058177cc246aa5d9b0ba70f4`](https://github.com/medusajs/medusa/commit/5a96bb7da463280a058177cc246aa5d9b0ba70f4) Thanks [@juanzgc](https://github.com/juanzgc)! - Improve error messaging for file uploads

- [#14049](https://github.com/medusajs/medusa/pull/14049) [`f2f3a8e1e1e656f4aea2b25402df25fced6f768e`](https://github.com/medusajs/medusa/commit/f2f3a8e1e1e656f4aea2b25402df25fced6f768e) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): reference global vite bin from scripts

- [#13994](https://github.com/medusajs/medusa/pull/13994) [`6898ca758c6efc33f9f519e4d7db9b5bd549a87b`](https://github.com/medusajs/medusa/commit/6898ca758c6efc33f9f519e4d7db9b5bd549a87b) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): update orders page filters to match interface expected by old DataTable component

- [#14167](https://github.com/medusajs/medusa/pull/14167) [`8f1b97898b8abf0b860d89480fa8f1c58ed239f3`](https://github.com/medusajs/medusa/commit/8f1b97898b8abf0b860d89480fa8f1c58ed239f3) Thanks [@adevinwild](https://github.com/adevinwild)! - Enable sorting by default based on the `apiColumn` state

- [#13547](https://github.com/medusajs/medusa/pull/13547) [`1762f73bd903d7e447f9067cc63e172ac58a0f39`](https://github.com/medusajs/medusa/commit/1762f73bd903d7e447f9067cc63e172ac58a0f39) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(admin-vite-plugin,dashboard): support for react-router's splat and optional segments

- [#13946](https://github.com/medusajs/medusa/pull/13946) [`213c344804fb1077aaca3e3cefbd1653ae559899`](https://github.com/medusajs/medusa/commit/213c344804fb1077aaca3e3cefbd1653ae559899) Thanks [@bqst](https://github.com/bqst)! - feat(dashboard): add custom admin route ranking feature

- [#13760](https://github.com/medusajs/medusa/pull/13760) [`536a3f802c92960b1eab48c37db25a8c542fd231`](https://github.com/medusajs/medusa/commit/536a3f802c92960b1eab48c37db25a8c542fd231) Thanks [@fPolic](https://github.com/fPolic)! - feat: promotion usage limit

- [#14128](https://github.com/medusajs/medusa/pull/14128) [`5da51064d7936c6d7a459cfa8b34eada65163e03`](https://github.com/medusajs/medusa/commit/5da51064d7936c6d7a459cfa8b34eada65163e03) Thanks [@fPolic](https://github.com/fPolic)! - feat: carry over promotions toggle on exchanges

- [#13935](https://github.com/medusajs/medusa/pull/13935) [`67744f45795636ff0702b4d0626ed8a44fb5cb76`](https://github.com/medusajs/medusa/commit/67744f45795636ff0702b4d0626ed8a44fb5cb76) Thanks [@ZeB4la](https://github.com/ZeB4la)! - feat(dashboard): add pt-PT translation and register locale

- [#13986](https://github.com/medusajs/medusa/pull/13986) [`3ca1e1df3314370580507a864b12128770d37273`](https://github.com/medusajs/medusa/commit/3ca1e1df3314370580507a864b12128770d37273) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): fix import for ptPT locale

- [#13997](https://github.com/medusajs/medusa/pull/13997) [`4bbf0d23674856f2d9fd0a9d137a478bc90b4cdb`](https://github.com/medusajs/medusa/commit/4bbf0d23674856f2d9fd0a9d137a478bc90b4cdb) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): use order version 1 for the initial node of activity timeline

- [#14024](https://github.com/medusajs/medusa/pull/14024) [`6746fecd727823b233a90edb1819d08555124464`](https://github.com/medusajs/medusa/commit/6746fecd727823b233a90edb1819d08555124464) Thanks [@adrien2p](https://github.com/adrien2p)! - Chore/order custom display

- [#14013](https://github.com/medusajs/medusa/pull/14013) [`c93f77d1b20395db171016b2710a6ddf95da9851`](https://github.com/medusajs/medusa/commit/c93f77d1b20395db171016b2710a6ddf95da9851) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore: Allow injection of our JS-SDK's auth type in dashboard

- Updated dependencies [[`00aa2c13bc37223029e40b38f3e2bedd8ed1e816`](https://github.com/medusajs/medusa/commit/00aa2c13bc37223029e40b38f3e2bedd8ed1e816), [`5da51064d7936c6d7a459cfa8b34eada65163e03`](https://github.com/medusajs/medusa/commit/5da51064d7936c6d7a459cfa8b34eada65163e03)]:
  - @medusajs/js-sdk@2.12.0
  - @medusajs/admin-shared@2.12.0
  - @medusajs/icons@2.12.0
  - @medusajs/ui@4.0.28

## 2.11.3

### Patch Changes

- [#13910](https://github.com/medusajs/medusa/pull/13910) [`224ab39a81e8d3cf3d6fa3ff5eee82541f64728d`](https://github.com/medusajs/medusa/commit/224ab39a81e8d3cf3d6fa3ff5eee82541f64728d) Thanks [@adrien2p](https://github.com/adrien2p)! - chore(): Dependencies cleanup and improvements

- [#13940](https://github.com/medusajs/medusa/pull/13940) [`afb40d437b3cc4ceb015df70985b2f005f40eaff`](https://github.com/medusajs/medusa/commit/afb40d437b3cc4ceb015df70985b2f005f40eaff) Thanks [@adrien2p](https://github.com/adrien2p)! - chore(): Cleanup and organize deps

- [#13958](https://github.com/medusajs/medusa/pull/13958) [`c6556d1256e4d0c1e001069a7ada4a902c6bbe86`](https://github.com/medusajs/medusa/commit/c6556d1256e4d0c1e001069a7ada4a902c6bbe86) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - Inlude missing Shipping Profile Id and Product Sales Channel 1 columns to product import CSV template

- [#13949](https://github.com/medusajs/medusa/pull/13949) [`0426568569a2d6b2a0bd61c9378787e258221610`](https://github.com/medusajs/medusa/commit/0426568569a2d6b2a0bd61c9378787e258221610) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - Update problematic dependency array of InfiniteList useEffect to avoid infinite loop.

- Updated dependencies [[`224ab39a81e8d3cf3d6fa3ff5eee82541f64728d`](https://github.com/medusajs/medusa/commit/224ab39a81e8d3cf3d6fa3ff5eee82541f64728d), [`afb40d437b3cc4ceb015df70985b2f005f40eaff`](https://github.com/medusajs/medusa/commit/afb40d437b3cc4ceb015df70985b2f005f40eaff), [`37563987b8fe75c9acfe62957a33e8398977647a`](https://github.com/medusajs/medusa/commit/37563987b8fe75c9acfe62957a33e8398977647a)]:
  - @medusajs/admin-shared@2.11.3
  - @medusajs/icons@2.11.3
  - @medusajs/js-sdk@2.11.3
  - @medusajs/ui@4.0.27

## 2.11.2

### Patch Changes

- [#13860](https://github.com/medusajs/medusa/pull/13860) [`9f154c308ec62093c8e6c233767760be3148d917`](https://github.com/medusajs/medusa/commit/9f154c308ec62093c8e6c233767760be3148d917) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - fix(dashboard): Limit number of ids passed in tax region override queries to avoid PayloadTooLargeError

- [#13881](https://github.com/medusajs/medusa/pull/13881) [`1594c13962436c78dbb1b304aa3c657cc8ff2d9c`](https://github.com/medusajs/medusa/commit/1594c13962436c78dbb1b304aa3c657cc8ff2d9c) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): preserve old image ids when deleting a product image

- [#13874](https://github.com/medusajs/medusa/pull/13874) [`ac6754f008a5ecc3fa2677e74a681b0e23014043`](https://github.com/medusajs/medusa/commit/ac6754f008a5ecc3fa2677e74a681b0e23014043) Thanks [@bqst](https://github.com/bqst)! - feat(admin): Change admin order list default sort

- [#13861](https://github.com/medusajs/medusa/pull/13861) [`c1c0e1490a25693f26852d74c56071d46e88d363`](https://github.com/medusajs/medusa/commit/c1c0e1490a25693f26852d74c56071d46e88d363) Thanks [@radeknapora](https://github.com/radeknapora)! - fix(dashboard) standardize heading levels for consistent hierarchy

- [#13623](https://github.com/medusajs/medusa/pull/13623) [`47572816778e21432d0201f4b2642a765c86fdbc`](https://github.com/medusajs/medusa/commit/47572816778e21432d0201f4b2642a765c86fdbc) Thanks [@fPolic](https://github.com/fPolic)! - feat: scoped variant images

- [#13905](https://github.com/medusajs/medusa/pull/13905) [`d5fc46b22240d73d94d4040189f98da0126773bd`](https://github.com/medusajs/medusa/commit/d5fc46b22240d73d94d4040189f98da0126773bd) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard): variant images list thumbnail + refactor form state management

- [#13872](https://github.com/medusajs/medusa/pull/13872) [`47b2f7f888edd006319d78cbfc3f3c5349ab08f7`](https://github.com/medusajs/medusa/commit/47b2f7f888edd006319d78cbfc3f3c5349ab08f7) Thanks [@bqst](https://github.com/bqst)! - 🐛 Fix admin promotion list sort

- [#13851](https://github.com/medusajs/medusa/pull/13851) [`0244f029aae2fc077d51df277aab5b6564f364a6`](https://github.com/medusajs/medusa/commit/0244f029aae2fc077d51df277aab5b6564f364a6) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(dashboard): type-safe i18n for UI extensions

- [#13787](https://github.com/medusajs/medusa/pull/13787) [`2eca81ec0fc572409c36b0ade11c8ccf499469aa`](https://github.com/medusajs/medusa/commit/2eca81ec0fc572409c36b0ade11c8ccf499469aa) Thanks [@kevinresol](https://github.com/kevinresol)! - add input field for tracking_url and label_url in shipment form

- [#13863](https://github.com/medusajs/medusa/pull/13863) [`ef798160ea689ece75f6ae9022faedf301b1306d`](https://github.com/medusajs/medusa/commit/ef798160ea689ece75f6ae9022faedf301b1306d) Thanks [@siddarthan007](https://github.com/siddarthan007)! - Fixed a bug in product attributes form such that it now accepts decimal values

- Updated dependencies [[`47572816778e21432d0201f4b2642a765c86fdbc`](https://github.com/medusajs/medusa/commit/47572816778e21432d0201f4b2642a765c86fdbc)]:
  - @medusajs/js-sdk@2.11.2
  - @medusajs/admin-shared@2.11.2
  - @medusajs/icons@2.11.2
  - @medusajs/ui@4.0.26

## 2.11.1

### Patch Changes

- [#13763](https://github.com/medusajs/medusa/pull/13763) [`226984cf0f229bec00ee33a3a1a981b57889c11a`](https://github.com/medusajs/medusa/commit/226984cf0f229bec00ee33a3a1a981b57889c11a) Thanks [@leobenzol](https://github.com/leobenzol)! - feat(admin-\*,dashboard): add dashboard i18n extensions

- [#13766](https://github.com/medusajs/medusa/pull/13766) [`fe4e7481a9ee6e360623d15ecfaf51f3df00f9d7`](https://github.com/medusajs/medusa/commit/fe4e7481a9ee6e360623d15ecfaf51f3df00f9d7) Thanks [@willbouch](https://github.com/willbouch)! - feat(order,dashboard): version order credit lines

- Updated dependencies [[`226984cf0f229bec00ee33a3a1a981b57889c11a`](https://github.com/medusajs/medusa/commit/226984cf0f229bec00ee33a3a1a981b57889c11a), [`22d23b148e610bd0dd1980620c2ebc85af65be55`](https://github.com/medusajs/medusa/commit/22d23b148e610bd0dd1980620c2ebc85af65be55)]:
  - @medusajs/admin-shared@2.11.1
  - @medusajs/js-sdk@2.11.1
  - @medusajs/icons@2.11.1
  - @medusajs/ui@4.0.25

## 2.11.0

### Patch Changes

- [#13404](https://github.com/medusajs/medusa/pull/13404) [`294c37564ca035dc9b658bdce1f6afb4ced3d916`](https://github.com/medusajs/medusa/commit/294c37564ca035dc9b658bdce1f6afb4ced3d916) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): add campaign without currency to promotion

- [#13596](https://github.com/medusajs/medusa/pull/13596) [`9538df2eaff8a30604291eda8f46b4ea87eb1ca9`](https://github.com/medusajs/medusa/commit/9538df2eaff8a30604291eda8f46b4ea87eb1ca9) Thanks [@bqst](https://github.com/bqst)! - fix(dashboard): copy phone on order customer info

- [#13451](https://github.com/medusajs/medusa/pull/13451) [`7dc3b0c5ffdf8eb7070ee5cfd8155c6c4de5c0b1`](https://github.com/medusajs/medusa/commit/7dc3b0c5ffdf8eb7070ee5cfd8155c6c4de5c0b1) Thanks [@fPolic](https://github.com/fPolic)! - feat: support limiting promotion usage by attribute

- [#13521](https://github.com/medusajs/medusa/pull/13521) [`a1c56d29d0c63521c00e3a54beffd7041023f430`](https://github.com/medusajs/medusa/commit/a1c56d29d0c63521c00e3a54beffd7041023f430) Thanks [@patelaryan0914](https://github.com/patelaryan0914)! - fix(dashboard):replace native select Element in CountrySelect & ProvinceSelect with Select(Medusa UI).

- [#13631](https://github.com/medusajs/medusa/pull/13631) [`d30806533c181be39b97b0321a44390cd31acd3c`](https://github.com/medusajs/medusa/commit/d30806533c181be39b97b0321a44390cd31acd3c) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): create refund form broken when no payment id defined

- [#13756](https://github.com/medusajs/medusa/pull/13756) [`8642d41aaca843d008b44b0fd9f1fecd0be4a7cf`](https://github.com/medusajs/medusa/commit/8642d41aaca843d008b44b0fd9f1fecd0be4a7cf) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): add error message in toaster on product delete

- [#13578](https://github.com/medusajs/medusa/pull/13578) [`6e806942c7961eeb1d80abca0f9b4bf2e663f6b3`](https://github.com/medusajs/medusa/commit/6e806942c7961eeb1d80abca0f9b4bf2e663f6b3) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard, order): set return status on cancel

- [#13592](https://github.com/medusajs/medusa/pull/13592) [`c3ae529b40368eddb3265de9cf4a6f54e15d16d7`](https://github.com/medusajs/medusa/commit/c3ae529b40368eddb3265de9cf4a6f54e15d16d7) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): payment providers select

- [#13575](https://github.com/medusajs/medusa/pull/13575) [`5e827ec95d0f721e62c0d4e8c603bda7ddc0929c`](https://github.com/medusajs/medusa/commit/5e827ec95d0f721e62c0d4e8c603bda7ddc0929c) Thanks [@willbouch](https://github.com/willbouch)! - feat(admin-shared,dashboard,js-sdk,types,payment): refund reasons in dashboard

- [#13699](https://github.com/medusajs/medusa/pull/13699) [`e9b7a8c1f3c6f3d6d4447d8f57f15d20dedf0d28`](https://github.com/medusajs/medusa/commit/e9b7a8c1f3c6f3d6d4447d8f57f15d20dedf0d28) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): nan in tax total

- [#13740](https://github.com/medusajs/medusa/pull/13740) [`723dc082f00d20eda7cb7d0fa01085509b4f5c47`](https://github.com/medusajs/medusa/commit/723dc082f00d20eda7cb7d0fa01085509b4f5c47) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): budget labels and remove promo code

- [#13566](https://github.com/medusajs/medusa/pull/13566) [`459fbcdf998a506d80abb758bc7648126c6c96f8`](https://github.com/medusajs/medusa/commit/459fbcdf998a506d80abb758bc7648126c6c96f8) Thanks [@docloulou](https://github.com/docloulou)! - feat(medusa,dashboard): Add support for configurable additional columns in entity views

- [#11252](https://github.com/medusajs/medusa/pull/11252) [`a75cf7fb36cf1858c6c9bda1126b092e923beff6`](https://github.com/medusajs/medusa/commit/a75cf7fb36cf1858c6c9bda1126b092e923beff6) Thanks [@MEClouds](https://github.com/MEClouds)! - feat(dashboard): support RTL in dashboard

- [#13565](https://github.com/medusajs/medusa/pull/13565) [`55f89b2151cbdd506f91be5e08451c954caaf1fc`](https://github.com/medusajs/medusa/commit/55f89b2151cbdd506f91be5e08451c954caaf1fc) Thanks [@docloulou](https://github.com/docloulou)! - fix(dashboard): add offset and limit to query parameters in useTableConfiguration

- [#13589](https://github.com/medusajs/medusa/pull/13589) [`7af9e3224cab141bf8c8283032cb508122a0f740`](https://github.com/medusajs/medusa/commit/7af9e3224cab141bf8c8283032cb508122a0f740) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): improve inventory level location management

- [#13723](https://github.com/medusajs/medusa/pull/13723) [`c6896ffa6a1bc5c0ee8c4eea55feebea3497e47d`](https://github.com/medusajs/medusa/commit/c6896ffa6a1bc5c0ee8c4eea55feebea3497e47d) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): campaign UI improvements

- [#13587](https://github.com/medusajs/medusa/pull/13587) [`edf29b3bd22de1a0f6a7e4eb8715641cd17b7956`](https://github.com/medusajs/medusa/commit/edf29b3bd22de1a0f6a7e4eb8715641cd17b7956) Thanks [@willbouch](https://github.com/willbouch)! - feat(dashboard): select refund reason in refund form

- [#13711](https://github.com/medusajs/medusa/pull/13711) [`82f3b0413a0a56d09d5aefdabc1ae8f3adb7c82b`](https://github.com/medusajs/medusa/commit/82f3b0413a0a56d09d5aefdabc1ae8f3adb7c82b) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): export with filters not working

- [#13571](https://github.com/medusajs/medusa/pull/13571) [`10787c865f04f231cd3d5b9709c417b1fd2e2130`](https://github.com/medusajs/medusa/commit/10787c865f04f231cd3d5b9709c417b1fd2e2130) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard): refactor location list UI to use data table

- Updated dependencies [[`7dc3b0c5ffdf8eb7070ee5cfd8155c6c4de5c0b1`](https://github.com/medusajs/medusa/commit/7dc3b0c5ffdf8eb7070ee5cfd8155c6c4de5c0b1), [`6a91f79f443ff72cba8ee7612a1e1c681af125ec`](https://github.com/medusajs/medusa/commit/6a91f79f443ff72cba8ee7612a1e1c681af125ec), [`76bf364440959b00926719db1c8a0e4a0e418879`](https://github.com/medusajs/medusa/commit/76bf364440959b00926719db1c8a0e4a0e418879), [`5e827ec95d0f721e62c0d4e8c603bda7ddc0929c`](https://github.com/medusajs/medusa/commit/5e827ec95d0f721e62c0d4e8c603bda7ddc0929c)]:
  - @medusajs/js-sdk@2.11.0
  - @medusajs/admin-shared@2.11.0
  - @medusajs/icons@2.11.0
  - @medusajs/ui@4.0.24

## 2.10.3

### Patch Changes

- [#11613](https://github.com/medusajs/medusa/pull/11613) [`5e5f628d87a78962978fe105f4c5ef41b1b4f57c`](https://github.com/medusajs/medusa/commit/5e5f628d87a78962978fe105f4c5ef41b1b4f57c) Thanks [@docloulou](https://github.com/docloulou)! - feat(dashboard): update display of tracking/label URLs on order details

- [#13214](https://github.com/medusajs/medusa/pull/13214) [`dcca42ec5105dfc0ca9075bbbfbe14a786ca4955`](https://github.com/medusajs/medusa/commit/dcca42ec5105dfc0ca9075bbbfbe14a786ca4955) Thanks [@tehaulp](https://github.com/tehaulp)! - fix(dashboard): added missing currencies

- Updated dependencies [[`25634b038248ab6501af719faec79b59b496bada`](https://github.com/medusajs/medusa/commit/25634b038248ab6501af719faec79b59b496bada), [`1b30b656b3f9592adaf6288021896ea79ca95df0`](https://github.com/medusajs/medusa/commit/1b30b656b3f9592adaf6288021896ea79ca95df0)]:
  - @medusajs/js-sdk@2.10.3
  - @medusajs/admin-shared@2.10.3
  - @medusajs/icons@2.10.3
  - @medusajs/ui@4.0.23

## 2.10.2

### Patch Changes

- [#13373](https://github.com/medusajs/medusa/pull/13373) [`753e8081c49ba88ff4b0afa91f48bff2e0109b9c`](https://github.com/medusajs/medusa/commit/753e8081c49ba88ff4b0afa91f48bff2e0109b9c) Thanks [@pepijn-vanvlaanderen](https://github.com/pepijn-vanvlaanderen)! - Fix promotion expired status check when limit is null

- [#11944](https://github.com/medusajs/medusa/pull/11944) [`ccff121691a454e2e2906c3964dc7b12ec6d221e`](https://github.com/medusajs/medusa/commit/ccff121691a454e2e2906c3964dc7b12ec6d221e) Thanks [@SteelRazor47](https://github.com/SteelRazor47)! - fix(dashboard): disable broken autofocus in SO cond. price form

- [#13075](https://github.com/medusajs/medusa/pull/13075) [`963a613d1d1c7e15cec21e47ab6932ccd4b0b008`](https://github.com/medusajs/medusa/commit/963a613d1d1c7e15cec21e47ab6932ccd4b0b008) Thanks [@lemonteeea](https://github.com/lemonteeea)! - fix(dashboard): fix pagination when adding products to price list

- [#13423](https://github.com/medusajs/medusa/pull/13423) [`ecf368e2bd9cfff4ecf9f98e78a7827b026e53a5`](https://github.com/medusajs/medusa/commit/ecf368e2bd9cfff4ecf9f98e78a7827b026e53a5) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): edit rules clear and reset

- [#13407](https://github.com/medusajs/medusa/pull/13407) [`9b3831d2587bd03346dad3900528268f4e71eeec`](https://github.com/medusajs/medusa/commit/9b3831d2587bd03346dad3900528268f4e71eeec) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): support more decimals for tx rates

- [#13081](https://github.com/medusajs/medusa/pull/13081) [`75e85414cc0c37879191379ec3f8cb87d55ca349`](https://github.com/medusajs/medusa/commit/75e85414cc0c37879191379ec3f8cb87d55ca349) Thanks [@rbxorkt12](https://github.com/rbxorkt12)! - feat(dashboard): improve Korean transl and add missing keys

- [#13371](https://github.com/medusajs/medusa/pull/13371) [`b7fef5b7ef3bec53d9ea4d836f5f97da541816cc`](https://github.com/medusajs/medusa/commit/b7fef5b7ef3bec53d9ea4d836f5f97da541816cc) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): promotion decimal value definition

- [#13324](https://github.com/medusajs/medusa/pull/13324) [`f53f027ce68b0518968482dccafeadd68cc55433`](https://github.com/medusajs/medusa/commit/f53f027ce68b0518968482dccafeadd68cc55433) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): rules form operator change

- [#13414](https://github.com/medusajs/medusa/pull/13414) [`e67974ffe55b12cc9c80410f69741a57a9b68a3f`](https://github.com/medusajs/medusa/commit/e67974ffe55b12cc9c80410f69741a57a9b68a3f) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): customer `has_acccount` flag

- [#13313](https://github.com/medusajs/medusa/pull/13313) [`2f6edf367abb9d3e71f398c3b98a749b73517ea6`](https://github.com/medusajs/medusa/commit/2f6edf367abb9d3e71f398c3b98a749b73517ea6) Thanks [@willbouch](https://github.com/willbouch)! - feat(dashboard,cart,types,utils): refine order details summary

- [#13426](https://github.com/medusajs/medusa/pull/13426) [`88170a62398917dfa63c5de541066bb51262c3ff`](https://github.com/medusajs/medusa/commit/88170a62398917dfa63c5de541066bb51262c3ff) Thanks [@galdoway](https://github.com/galdoway)! - fix(dashboard): add missing translations to spanish file

- [#13445](https://github.com/medusajs/medusa/pull/13445) [`cda659ab170688af7476dd351233aecf74bf3231`](https://github.com/medusajs/medusa/commit/cda659ab170688af7476dd351233aecf74bf3231) Thanks [@radeknapora](https://github.com/radeknapora)! - fix(dashboard): update and add missing Polish translations

- [#13482](https://github.com/medusajs/medusa/pull/13482) [`b8b9b3ac74e3a60b4775112aa30ac6249f44f64c`](https://github.com/medusajs/medusa/commit/b8b9b3ac74e3a60b4775112aa30ac6249f44f64c) Thanks [@appinteractive](https://github.com/appinteractive)! - fix(dashboard): german translation issues

- [#13178](https://github.com/medusajs/medusa/pull/13178) [`1b681a79da02aec3f872baa2213a4b2423d73e97`](https://github.com/medusajs/medusa/commit/1b681a79da02aec3f872baa2213a4b2423d73e97) Thanks [@Amirkhon](https://github.com/Amirkhon)! - feat(dashboard,currency): added Tajikistani somoni currency

- Updated dependencies []:
  - @medusajs/js-sdk@2.10.2
  - @medusajs/admin-shared@2.10.2
  - @medusajs/icons@2.10.2
  - @medusajs/ui@4.0.22

## 2.10.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.10.1
  - @medusajs/js-sdk@2.10.1
  - @medusajs/icons@2.10.1
  - @medusajs/ui@4.0.21

## 2.10.0

### Patch Changes

- [#13267](https://github.com/medusajs/medusa/pull/13267) [`319a941d998b7a245507710568269261ee9c4950`](https://github.com/medusajs/medusa/commit/319a941d998b7a245507710568269261ee9c4950) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): zero in float currency inputs

- [#13219](https://github.com/medusajs/medusa/pull/13219) [`e7b45f5fde288431a916f5cd55b70b40ca74f740`](https://github.com/medusajs/medusa/commit/e7b45f5fde288431a916f5cd55b70b40ca74f740) Thanks [@larsdecker](https://github.com/larsdecker)! - Improved the German Admin Translations

- [#13263](https://github.com/medusajs/medusa/pull/13263) [`486621383a79e83c831933c1a0ffdae58a695cb0`](https://github.com/medusajs/medusa/commit/486621383a79e83c831933c1a0ffdae58a695cb0) Thanks [@willbouch](https://github.com/willbouch)! - feat(dashboard,core-flows,js-sdk,link-modules,promotion): free shipping promotion in dashboard

- [#12572](https://github.com/medusajs/medusa/pull/12572) [`2f594291ad8d227b499b80a5bfe66f5963d42d6a`](https://github.com/medusajs/medusa/commit/2f594291ad8d227b499b80a5bfe66f5963d42d6a) Thanks [@fPolic](https://github.com/fPolic)! - fix(core-flows, dashboard, types): improve allocation flows in Admin

- [#13266](https://github.com/medusajs/medusa/pull/13266) [`36c20ed1888d11d959a5107880df41cb120c7b73`](https://github.com/medusajs/medusa/commit/36c20ed1888d11d959a5107880df41cb120c7b73) Thanks [@gladius882](https://github.com/gladius882)! - add missing polish translations

- [#13269](https://github.com/medusajs/medusa/pull/13269) [`2d62e289131363f96668a7aaffee54b8c8114e53`](https://github.com/medusajs/medusa/commit/2d62e289131363f96668a7aaffee54b8c8114e53) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): show fulfilment option on SO edit

- [#13226](https://github.com/medusajs/medusa/pull/13226) [`67d3660abf3ceeac3f04006fe5e92d2fa7c0ccad`](https://github.com/medusajs/medusa/commit/67d3660abf3ceeac3f04006fe5e92d2fa7c0ccad) Thanks [@willbouch](https://github.com/willbouch)! - feat(dashboard, core-flows): associate shipping option to type

- [#13260](https://github.com/medusajs/medusa/pull/13260) [`9b38b750def5c5cb7a83850c95435bffaae48b2a`](https://github.com/medusajs/medusa/commit/9b38b750def5c5cb7a83850c95435bffaae48b2a) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard): shipping option tax rate overrides UI

- [#13297](https://github.com/medusajs/medusa/pull/13297) [`87a61baf8fec17929002cc78bb8b4becc7dfd20d`](https://github.com/medusajs/medusa/commit/87a61baf8fec17929002cc78bb8b4becc7dfd20d) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): handle large resource count in tax rule override edit form

- [#13323](https://github.com/medusajs/medusa/pull/13323) [`65dfcf9be4a4cc5ffac1794879fc1bc51956d296`](https://github.com/medusajs/medusa/commit/65dfcf9be4a4cc5ffac1794879fc1bc51956d296) Thanks [@willbouch](https://github.com/willbouch)! - chore(dashboard): move shipping option type page

- [#13111](https://github.com/medusajs/medusa/pull/13111) [`c6b836bb03e0824ada0bce214d3ae0c99396a87d`](https://github.com/medusajs/medusa/commit/c6b836bb03e0824ada0bce214d3ae0c99396a87d) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): create product selected inventory item display

- [#13272](https://github.com/medusajs/medusa/pull/13272) [`7f5b9fc5fa47e8e73c7afe54aa1bde4dd035086e`](https://github.com/medusajs/medusa/commit/7f5b9fc5fa47e8e73c7afe54aa1bde4dd035086e) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(medusa,dashboard): Retrieve `metadata` for product_tags by default and add metadta UI to product tag domain in admin dashboard

- [#13208](https://github.com/medusajs/medusa/pull/13208) [`4b3c43fe92d99a98b3d7b9ee6705114de01cbc5d`](https://github.com/medusajs/medusa/commit/4b3c43fe92d99a98b3d7b9ee6705114de01cbc5d) Thanks [@willbouch](https://github.com/willbouch)! - feat(dashboard, js-sdk): shipping option type mngmt dashboard

- [#13242](https://github.com/medusajs/medusa/pull/13242) [`492e0189573ffad4977a3559d71f39bf94d8b45d`](https://github.com/medusajs/medusa/commit/492e0189573ffad4977a3559d71f39bf94d8b45d) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard,core-flows,js-sdk,types,medusa): listing order's shipping option

- [#13053](https://github.com/medusajs/medusa/pull/13053) [`20b8187e2ac2886cc3e9e66a6b68ad12106219a3`](https://github.com/medusajs/medusa/commit/20b8187e2ac2886cc3e9e66a6b68ad12106219a3) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): include end of the range date in filter results

- [#12624](https://github.com/medusajs/medusa/pull/12624) [`6d8e4acdc794878755fdc411ac9cb5c05fbac06b`](https://github.com/medusajs/medusa/commit/6d8e4acdc794878755fdc411ac9cb5c05fbac06b) Thanks [@fPolic](https://github.com/fPolic)! - chore(dashboard): migrate inventory location levels table

- Updated dependencies [[`486621383a79e83c831933c1a0ffdae58a695cb0`](https://github.com/medusajs/medusa/commit/486621383a79e83c831933c1a0ffdae58a695cb0), [`4b3c43fe92d99a98b3d7b9ee6705114de01cbc5d`](https://github.com/medusajs/medusa/commit/4b3c43fe92d99a98b3d7b9ee6705114de01cbc5d), [`492e0189573ffad4977a3559d71f39bf94d8b45d`](https://github.com/medusajs/medusa/commit/492e0189573ffad4977a3559d71f39bf94d8b45d), [`5b7a0412463ebab1dbc86c29024c1fd326ac47fc`](https://github.com/medusajs/medusa/commit/5b7a0412463ebab1dbc86c29024c1fd326ac47fc)]:
  - @medusajs/js-sdk@2.10.0
  - @medusajs/admin-shared@2.10.0
  - @medusajs/ui@4.0.20
  - @medusajs/icons@2.10.0

## 2.9.0

### Patch Changes

- [#13150](https://github.com/medusajs/medusa/pull/13150) [`b7083b9f0f21d0b6d9f3f3afd65b7ae0f8d378dc`](https://github.com/medusajs/medusa/commit/b7083b9f0f21d0b6d9f3f3afd65b7ae0f8d378dc) Thanks [@willbouch](https://github.com/willbouch)! - fix(dashboard): variants disappearing when removing an option on product creation

- [#11982](https://github.com/medusajs/medusa/pull/11982) [`4da237f615b8cf1dac7935f2faeb97f2c145c62f`](https://github.com/medusajs/medusa/commit/4da237f615b8cf1dac7935f2faeb97f2c145c62f) Thanks [@SteelRazor47](https://github.com/SteelRazor47)! - fix(dashboard): correct overflow in a few settings edit forms

- [#13094](https://github.com/medusajs/medusa/pull/13094) [`0452eba20b44be5a25eb371541172f39f29194b4`](https://github.com/medusajs/medusa/commit/0452eba20b44be5a25eb371541172f39f29194b4) Thanks [@fPolic](https://github.com/fPolic)! - chore(dashboard): add missing US state

- Updated dependencies []:
  - @medusajs/js-sdk@2.9.0
  - @medusajs/admin-shared@2.9.0
  - @medusajs/icons@2.9.0
  - @medusajs/ui@4.0.19

## 2.8.8

### Patch Changes

- [#12989](https://github.com/medusajs/medusa/pull/12989) [`3fa1db9dea27d99d7b5796281f118210f35a2880`](https://github.com/medusajs/medusa/commit/3fa1db9dea27d99d7b5796281f118210f35a2880) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): allocation UI for orders with more than 20 reservation items

- [#13019](https://github.com/medusajs/medusa/pull/13019) [`439c7118450c5f9ee0b541de9014093a42b7d0ea`](https://github.com/medusajs/medusa/commit/439c7118450c5f9ee0b541de9014093a42b7d0ea) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard, product): update product attributes

- [#12939](https://github.com/medusajs/medusa/pull/12939) [`491b08e0448e3e7d69c09b9516c39f50e2f691a0`](https://github.com/medusajs/medusa/commit/491b08e0448e3e7d69c09b9516c39f50e2f691a0) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): clearing multiitem combobox

- Updated dependencies [[`0db5bf6f8cfb47c67435f92733879e990b500d83`](https://github.com/medusajs/medusa/commit/0db5bf6f8cfb47c67435f92733879e990b500d83)]:
  - @medusajs/js-sdk@2.8.8
  - @medusajs/admin-shared@2.8.8
  - @medusajs/icons@2.8.8
  - @medusajs/ui@4.0.18

## 2.8.7

### Patch Changes

- [#12897](https://github.com/medusajs/medusa/pull/12897) [`1438b394aea8b570fa6703543faaea506ef816b0`](https://github.com/medusajs/medusa/commit/1438b394aea8b570fa6703543faaea506ef816b0) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): show TIP flag only for fixed promotions

- [#12885](https://github.com/medusajs/medusa/pull/12885) [`42be9a88d61a11db7aebde2d6f4d96d43f54ea79`](https://github.com/medusajs/medusa/commit/42be9a88d61a11db7aebde2d6f4d96d43f54ea79) Thanks [@olivermrbl](https://github.com/olivermrbl)! - fix: Update TIP on promotions

- Updated dependencies []:
  - @medusajs/js-sdk@2.8.7
  - @medusajs/admin-shared@2.8.7
  - @medusajs/icons@2.8.7
  - @medusajs/ui@4.0.17

## 2.8.6

### Patch Changes

- Updated dependencies [[`4b224d5effda952d7d87b96dd30407178edf4115`](https://github.com/medusajs/medusa/commit/4b224d5effda952d7d87b96dd30407178edf4115)]:
  - @medusajs/ui@4.0.16
  - @medusajs/admin-shared@2.8.6
  - @medusajs/js-sdk@2.8.6
  - @medusajs/icons@2.8.6

## 2.8.5

### Patch Changes

- [#12643](https://github.com/medusajs/medusa/pull/12643) [`f2cb528a5650fe112ca8eeb4bdffc5f0b217338a`](https://github.com/medusajs/medusa/commit/f2cb528a5650fe112ca8eeb4bdffc5f0b217338a) Thanks [@thetutlage](https://github.com/thetutlage)! - feat: wire up direct uploads with local file provider

- [#12697](https://github.com/medusajs/medusa/pull/12697) [`ce202968c6f5f1a54238defcd3dbcba6025c32db`](https://github.com/medusajs/medusa/commit/ce202968c6f5f1a54238defcd3dbcba6025c32db) Thanks [@thetutlage](https://github.com/thetutlage)! - fix: update product import template

- [#11885](https://github.com/medusajs/medusa/pull/11885) [`44d1d186890cd44b20e41b60d1e217bc3d4b2a51`](https://github.com/medusajs/medusa/commit/44d1d186890cd44b20e41b60d1e217bc3d4b2a51) Thanks [@riqwan](https://github.com/riqwan)! - feat(dashboard,types): add credit lines + loyalty changes

- [#12412](https://github.com/medusajs/medusa/pull/12412) [`2621f00bb035a6b909f9498a2bc98fdba8570ba9`](https://github.com/medusajs/medusa/commit/2621f00bb035a6b909f9498a2bc98fdba8570ba9) Thanks [@fPolic](https://github.com/fPolic)! - feat(promotion, dashboard, core-flows, cart, types, utils, medusa): tax inclusive promotions

- Updated dependencies [[`f2cb528a5650fe112ca8eeb4bdffc5f0b217338a`](https://github.com/medusajs/medusa/commit/f2cb528a5650fe112ca8eeb4bdffc5f0b217338a)]:
  - @medusajs/js-sdk@2.8.5
  - @medusajs/admin-shared@2.8.5
  - @medusajs/icons@2.8.5
  - @medusajs/ui@4.0.15

## 2.8.4

### Patch Changes

- [#12522](https://github.com/medusajs/medusa/pull/12522) [`341a8bb7eeac18460b0e466bda1f4b148e566495`](https://github.com/medusajs/medusa/commit/341a8bb7eeac18460b0e466bda1f4b148e566495) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): combobox initial item cache

- Updated dependencies []:
  - @medusajs/js-sdk@2.8.4
  - @medusajs/admin-shared@2.8.4
  - @medusajs/icons@2.8.4
  - @medusajs/ui@4.0.14

## 2.8.3

### Patch Changes

- [#12476](https://github.com/medusajs/medusa/pull/12476) [`b8ab053252f7c8f854b4b549b74c2cf0521bd8d5`](https://github.com/medusajs/medusa/commit/b8ab053252f7c8f854b4b549b74c2cf0521bd8d5) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): refund payment formatting

- Updated dependencies [[`9f376ff1f122c0f70559cf4f57813b9f2b608f3e`](https://github.com/medusajs/medusa/commit/9f376ff1f122c0f70559cf4f57813b9f2b608f3e), [`fca5ad77b41856867ec68b1e46d04f1bb71cbc76`](https://github.com/medusajs/medusa/commit/fca5ad77b41856867ec68b1e46d04f1bb71cbc76)]:
  - @medusajs/js-sdk@2.8.3
  - @medusajs/admin-shared@2.8.3
  - @medusajs/icons@2.8.3
  - @medusajs/ui@4.0.13

## 2.8.2

### Patch Changes

- Updated dependencies []:
  - @medusajs/js-sdk@2.8.2
  - @medusajs/admin-shared@2.8.2
  - @medusajs/icons@2.8.2
  - @medusajs/ui@4.0.12

## 2.8.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.8.1
  - @medusajs/js-sdk@2.8.1
  - @medusajs/icons@2.8.1
  - @medusajs/ui@4.0.11

## 2.8.0

### Patch Changes

- [#12297](https://github.com/medusajs/medusa/pull/12297) [`9cedeb182dc19d6127b602fc06e4b8850490e2a9`](https://github.com/medusajs/medusa/commit/9cedeb182dc19d6127b602fc06e4b8850490e2a9) Thanks [@fPolic](https://github.com/fPolic)! - feat(dashboard, js-sdk, medusa, tax, types): custom tax providers

- [#12371](https://github.com/medusajs/medusa/pull/12371) [`6aa1ebdee24fd3e2762317f31db4e4adcaba7566`](https://github.com/medusajs/medusa/commit/6aa1ebdee24fd3e2762317f31db4e4adcaba7566) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): inventory kit combobox state

- [#12383](https://github.com/medusajs/medusa/pull/12383) [`3fb4d5beb05510fc3727199f0387fae5c8642520`](https://github.com/medusajs/medusa/commit/3fb4d5beb05510fc3727199f0387fae5c8642520) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): call route modal onClose only on route change

- [#12450](https://github.com/medusajs/medusa/pull/12450) [`32e0194772cd44efa1930f2ee99f147fa2976f1f`](https://github.com/medusajs/medusa/commit/32e0194772cd44efa1930f2ee99f147fa2976f1f) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard, medusa): validate provider exists when creating a top level tax region

- [#12346](https://github.com/medusajs/medusa/pull/12346) [`cdb135e491b44c7573e7c568565366517576b90a`](https://github.com/medusajs/medusa/commit/cdb135e491b44c7573e7c568565366517576b90a) Thanks [@pepijn-vanvlaanderen](https://github.com/pepijn-vanvlaanderen)! - Added missing dependencies

- [#12447](https://github.com/medusajs/medusa/pull/12447) [`39e5eadefcf123c364240c665e8b455d1a8c38c0`](https://github.com/medusajs/medusa/commit/39e5eadefcf123c364240c665e8b455d1a8c38c0) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard, core-flows): allocation button condition and reservation recreation on fulfilment cancel

- [#11877](https://github.com/medusajs/medusa/pull/11877) [`353906614625ce8cc15c7d60537db697a69e160d`](https://github.com/medusajs/medusa/commit/353906614625ce8cc15c7d60537db697a69e160d) Thanks [@AmbroziuBaban](https://github.com/AmbroziuBaban)! - fix(dashboard): Admin Global Search broken for variants

- Updated dependencies [[`9cedeb182dc19d6127b602fc06e4b8850490e2a9`](https://github.com/medusajs/medusa/commit/9cedeb182dc19d6127b602fc06e4b8850490e2a9), [`4f6362b1cb1b84f01cc4cd277981aae7ae5797c9`](https://github.com/medusajs/medusa/commit/4f6362b1cb1b84f01cc4cd277981aae7ae5797c9)]:
  - @medusajs/js-sdk@2.8.0
  - @medusajs/ui@4.0.10
  - @medusajs/admin-shared@2.8.0
  - @medusajs/icons@2.8.0

## 2.7.1

### Patch Changes

- [#12198](https://github.com/medusajs/medusa/pull/12198) [`f6b20a943e14ad6689cc1e118ae08ebc49fde603`](https://github.com/medusajs/medusa/commit/f6b20a943e14ad6689cc1e118ae08ebc49fde603) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): properly register settings custom routes

- Updated dependencies [[`01542f69737b48346d924670296c551e4c4b47ec`](https://github.com/medusajs/medusa/commit/01542f69737b48346d924670296c551e4c4b47ec)]:
  - @medusajs/js-sdk@2.7.1
  - @medusajs/admin-shared@2.7.1
  - @medusajs/icons@2.7.1
  - @medusajs/ui@4.0.9

## 2.7.0

### Patch Changes

- [#12073](https://github.com/medusajs/medusa/pull/12073) [`f01e0868bd669b0203bd0f3db3bb908062b1f2d1`](https://github.com/medusajs/medusa/commit/f01e0868bd669b0203bd0f3db3bb908062b1f2d1) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): product create discountable flag

- [#11720](https://github.com/medusajs/medusa/pull/11720) [`ec56a8bc857a74788df6523af25914da95c4c1d8`](https://github.com/medusajs/medusa/commit/ec56a8bc857a74788df6523af25914da95c4c1d8) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(medusa,utils,test-utils,types,framework,dashboard,admin-vite-plugin,admib-bundler): Fix broken plugin dependencies in development server

- [#11871](https://github.com/medusajs/medusa/pull/11871) [`5ab15a29889870411b719ebad3fb94786baee45e`](https://github.com/medusajs/medusa/commit/5ab15a29889870411b719ebad3fb94786baee45e) Thanks [@riqwan](https://github.com/riqwan)! - feat(dashboard,js-sdk,admin-shared): add customer addresses + layout change

- [#11734](https://github.com/medusajs/medusa/pull/11734) [`cc4c5c86e227a6693d53ea6b5b9e62d0a7c57fa2`](https://github.com/medusajs/medusa/commit/cc4c5c86e227a6693d53ea6b5b9e62d0a7c57fa2) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - chore(ui-preset,icons,dashboard): Sync with Figma, and update ArrowRight import

- [#12004](https://github.com/medusajs/medusa/pull/12004) [`3145c5f20de69e42c7cefb981b12ba9814dddae3`](https://github.com/medusajs/medusa/commit/3145c5f20de69e42c7cefb981b12ba9814dddae3) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): product create trim inputs

- [#12028](https://github.com/medusajs/medusa/pull/12028) [`3dba58785fb2d8e79f1ea89daa9e4ab8810821c8`](https://github.com/medusajs/medusa/commit/3dba58785fb2d8e79f1ea89daa9e4ab8810821c8) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,medusa,types): allow searching for promotion rule options

- [#12149](https://github.com/medusajs/medusa/pull/12149) [`95a8c7b57ed751eaf858b6235431781ed0229f28`](https://github.com/medusajs/medusa/commit/95a8c7b57ed751eaf858b6235431781ed0229f28) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): product type metadata form

- [#12007](https://github.com/medusajs/medusa/pull/12007) [`29f6c2a8ddd802398e9ac2d090581832af7603a7`](https://github.com/medusajs/medusa/commit/29f6c2a8ddd802398e9ac2d090581832af7603a7) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): display pending difference in the create return form

- [#12030](https://github.com/medusajs/medusa/pull/12030) [`6d8390a529e784aaae886006af0b5d364c2d2aba`](https://github.com/medusajs/medusa/commit/6d8390a529e784aaae886006af0b5d364c2d2aba) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Allow empty subpaths for extension routes

- [#11955](https://github.com/medusajs/medusa/pull/11955) [`d53af655f02b7b8429359fd360e8740db773643d`](https://github.com/medusajs/medusa/commit/d53af655f02b7b8429359fd360e8740db773643d) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Reduce the size of the Notifcations trigger

- [#11825](https://github.com/medusajs/medusa/pull/11825) [`3063d6e6019d442d7bdc7a0d662fa00c232eb627`](https://github.com/medusajs/medusa/commit/3063d6e6019d442d7bdc7a0d662fa00c232eb627) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Include thumbnail in default product query

- [#11958](https://github.com/medusajs/medusa/pull/11958) [`a8513019db08d1345e79a15aea7f11389b4918d4`](https://github.com/medusajs/medusa/commit/a8513019db08d1345e79a15aea7f11389b4918d4) Thanks [@fPolic](https://github.com/fPolic)! - fix(core-flows,dashboard): handle PaymentCollection managemenet on OrderEdit when there is authorized amount

- [#12021](https://github.com/medusajs/medusa/pull/12021) [`350b6b9a71fc72ffd8a0a1beed685548c1a7cefa`](https://github.com/medusajs/medusa/commit/350b6b9a71fc72ffd8a0a1beed685548c1a7cefa) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): RMA allow shipping unset

- [#11871](https://github.com/medusajs/medusa/pull/11871) [`5ab15a29889870411b719ebad3fb94786baee45e`](https://github.com/medusajs/medusa/commit/5ab15a29889870411b719ebad3fb94786baee45e) Thanks [@riqwan](https://github.com/riqwan)! - feat(dashboard,js-sdk,admin-shared): add customer addresses + layout change

- Updated dependencies [[`c6f2f444ed0118b17ea970942d0256fe3bd4043a`](https://github.com/medusajs/medusa/commit/c6f2f444ed0118b17ea970942d0256fe3bd4043a), [`5ab15a29889870411b719ebad3fb94786baee45e`](https://github.com/medusajs/medusa/commit/5ab15a29889870411b719ebad3fb94786baee45e), [`cc4c5c86e227a6693d53ea6b5b9e62d0a7c57fa2`](https://github.com/medusajs/medusa/commit/cc4c5c86e227a6693d53ea6b5b9e62d0a7c57fa2), [`c3440e5e3812e3d1c6b82e9d4e41287398451611`](https://github.com/medusajs/medusa/commit/c3440e5e3812e3d1c6b82e9d4e41287398451611), [`0cc306bf562d8f1f1f1c09d9658463e2c8def465`](https://github.com/medusajs/medusa/commit/0cc306bf562d8f1f1f1c09d9658463e2c8def465), [`053326950d1e67bff1e39514527de3c6db33225b`](https://github.com/medusajs/medusa/commit/053326950d1e67bff1e39514527de3c6db33225b), [`c40fb01d9200283c5d69f3295e65fccc56a9a76f`](https://github.com/medusajs/medusa/commit/c40fb01d9200283c5d69f3295e65fccc56a9a76f), [`5ab15a29889870411b719ebad3fb94786baee45e`](https://github.com/medusajs/medusa/commit/5ab15a29889870411b719ebad3fb94786baee45e)]:
  - @medusajs/js-sdk@2.7.0
  - @medusajs/admin-shared@2.7.0
  - @medusajs/icons@2.7.0
  - @medusajs/ui@4.0.8

## 2.6.1

### Patch Changes

- [#11731](https://github.com/medusajs/medusa/pull/11731) [`4c28efaadc01fd0782721924c3c2eff0f6f9ba7a`](https://github.com/medusajs/medusa/commit/4c28efaadc01fd0782721924c3c2eff0f6f9ba7a) Thanks [@fPolic](https://github.com/fPolic)! - fix(dashboard): correctly format date cell time

- [#11738](https://github.com/medusajs/medusa/pull/11738) [`3b470f41427e487c68f89b8ee8155de716ffe861`](https://github.com/medusajs/medusa/commit/3b470f41427e487c68f89b8ee8155de716ffe861) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore: Remove ranges on Medusa packages

- Updated dependencies [[`3b470f41427e487c68f89b8ee8155de716ffe861`](https://github.com/medusajs/medusa/commit/3b470f41427e487c68f89b8ee8155de716ffe861)]:
  - @medusajs/icons@2.6.1
  - @medusajs/ui@4.0.7
  - @medusajs/js-sdk@2.6.1
  - @medusajs/admin-shared@2.6.1

## 2.6.0

### Patch Changes

- [#11487](https://github.com/medusajs/medusa/pull/11487) [`c28ae573e50b51bd3ef18de7c0e37b37963c423e`](https://github.com/medusajs/medusa/commit/c28ae573e50b51bd3ef18de7c0e37b37963c423e) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Use derrived state in DataTable

- [#11690](https://github.com/medusajs/medusa/pull/11690) [`954136f13a4ff00c0fa66d8159f43b2bce90355a`](https://github.com/medusajs/medusa/commit/954136f13a4ff00c0fa66d8159f43b2bce90355a) Thanks [@riqwan](https://github.com/riqwan)! - fix(dashboard): bust variant inventory cache on inventory update

- [#11664](https://github.com/medusajs/medusa/pull/11664) [`e23f204b7ca0f195e36fef2ba0bae7a686b8da4f`](https://github.com/medusajs/medusa/commit/e23f204b7ca0f195e36fef2ba0bae7a686b8da4f) Thanks [@fPolic](https://github.com/fPolic)! - fix(core-flows, dashboard, medusa): prevent creatiion of a fulfilment without items

- Updated dependencies []:
  - @medusajs/admin-shared@2.6.0
  - @medusajs/js-sdk@2.6.0
  - @medusajs/icons@2.6.0

## 2.5.1

### Patch Changes

- [#11466](https://github.com/medusajs/medusa/pull/11466) [`3b69f5a105de675fda014c8b76cd511a841716c4`](https://github.com/medusajs/medusa/commit/3b69f5a105de675fda014c8b76cd511a841716c4) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Properly delete metadata keys, and fix number parsing

- [#11488](https://github.com/medusajs/medusa/pull/11488) [`06cc658246687309291121f09205801e18537463`](https://github.com/medusajs/medusa/commit/06cc658246687309291121f09205801e18537463) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Allow using the Enter key in product create Textarea

- [#11305](https://github.com/medusajs/medusa/pull/11305) [`a88f6576bd06522f86fb2f8bd4b49f94bd4017c1`](https://github.com/medusajs/medusa/commit/a88f6576bd06522f86fb2f8bd4b49f94bd4017c1) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(dashboard,admin-vite-plugin): Add support for parallel routes

- [#11462](https://github.com/medusajs/medusa/pull/11462) [`b53ea77658aa4f17b41bf52c9f51c5b7a425556b`](https://github.com/medusajs/medusa/commit/b53ea77658aa4f17b41bf52c9f51c5b7a425556b) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(ui,dashboard): Move InlineTip to UI package

- [#11532](https://github.com/medusajs/medusa/pull/11532) [`0307304dc679bc1533e5826e0bb726f7895a0615`](https://github.com/medusajs/medusa/commit/0307304dc679bc1533e5826e0bb726f7895a0615) Thanks [@adrien2p](https://github.com/adrien2p)! - fix(dashboard): Prevent overfetching data

- [#11366](https://github.com/medusajs/medusa/pull/11366) [`03b8bda1ba31fa835ea6e8bba07160d4495039ef`](https://github.com/medusajs/medusa/commit/03b8bda1ba31fa835ea6e8bba07160d4495039ef) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Fix size of buttons and use Link to navigate

- [#11414](https://github.com/medusajs/medusa/pull/11414) [`47edd01deec79b394552cea349f1e41b7b88723b`](https://github.com/medusajs/medusa/commit/47edd01deec79b394552cea349f1e41b7b88723b) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(admin-vite-plugin,admin-bundler,ui,icons,dashboard,framework,types): Update Vite dependencies

- Updated dependencies [[`32ad13813bc267a04ea95d34a479efa5309b3051`](https://github.com/medusajs/medusa/commit/32ad13813bc267a04ea95d34a479efa5309b3051), [`38a57b1ddcaabeba78dba626b7ec7985df107d07`](https://github.com/medusajs/medusa/commit/38a57b1ddcaabeba78dba626b7ec7985df107d07), [`b53ea77658aa4f17b41bf52c9f51c5b7a425556b`](https://github.com/medusajs/medusa/commit/b53ea77658aa4f17b41bf52c9f51c5b7a425556b), [`3b4997840e624ef8da1a75744b4bfb5c5a371f7c`](https://github.com/medusajs/medusa/commit/3b4997840e624ef8da1a75744b4bfb5c5a371f7c), [`f00e6bf660ab96b9d41bc3d424c8d78c54eaa8e7`](https://github.com/medusajs/medusa/commit/f00e6bf660ab96b9d41bc3d424c8d78c54eaa8e7), [`47edd01deec79b394552cea349f1e41b7b88723b`](https://github.com/medusajs/medusa/commit/47edd01deec79b394552cea349f1e41b7b88723b)]:
  - @medusajs/js-sdk@2.5.1
  - @medusajs/ui@4.0.6
  - @medusajs/icons@2.5.1
  - @medusajs/admin-shared@2.5.1

## 2.5.0

### Patch Changes

- [#11300](https://github.com/medusajs/medusa/pull/11300) [`6db96c80d05730a9188937599baba2602f4e2a92`](https://github.com/medusajs/medusa/commit/6db96c80d05730a9188937599baba2602f4e2a92) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(ui,types): Add Metadata form for collection

- [#11361](https://github.com/medusajs/medusa/pull/11361) [`3dbef519d95cf694d06843cb694c0d2abdac2146`](https://github.com/medusajs/medusa/commit/3dbef519d95cf694d06843cb694c0d2abdac2146) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(admin-vite-plugin,icons,ui,dashboard): Upgrade vitest in all packages and align Vite version

- [#11338](https://github.com/medusajs/medusa/pull/11338) [`211997b137b64ad1c21bc4fc138195ce51d98ce4`](https://github.com/medusajs/medusa/commit/211997b137b64ad1c21bc4fc138195ce51d98ce4) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Remove wrongful import of utils function

- [#11106](https://github.com/medusajs/medusa/pull/11106) [`fcd3e2226ee389e89cc5b03defda9852cf99f624`](https://github.com/medusajs/medusa/commit/fcd3e2226ee389e89cc5b03defda9852cf99f624) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(ui,dashboard): Migrate SC tables to DataTable

- [#11357](https://github.com/medusajs/medusa/pull/11357) [`d00825485f14c1d13123046fdc8a18e9843b16ce`](https://github.com/medusajs/medusa/commit/d00825485f14c1d13123046fdc8a18e9843b16ce) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(ui,dashboard): Move Divider component to UI package

- [#11335](https://github.com/medusajs/medusa/pull/11335) [`7d208afb07a2ebf5f6a66b15139e31b03fda1e12`](https://github.com/medusajs/medusa/commit/7d208afb07a2ebf5f6a66b15139e31b03fda1e12) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Ensure conditional prices are assigned to region

- [#11195](https://github.com/medusajs/medusa/pull/11195) [`9822bd930b55f1dfe9429cc3dfc1c2d0d4edc754`](https://github.com/medusajs/medusa/commit/9822bd930b55f1dfe9429cc3dfc1c2d0d4edc754) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - chore(ui,dashboard): Use radix-ui package

- [#11285](https://github.com/medusajs/medusa/pull/11285) [`f07af7b93c86673e730dc4e5eba8df2572013f9f`](https://github.com/medusajs/medusa/commit/f07af7b93c86673e730dc4e5eba8df2572013f9f) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,core-flows,types,medusa): Allow editing Order metadata

- [#11196](https://github.com/medusajs/medusa/pull/11196) [`51d2960a5717c41e79312dd2269fb87e3a4a5b4c`](https://github.com/medusajs/medusa/commit/51d2960a5717c41e79312dd2269fb87e3a4a5b4c) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Allow admins to update default Sales Channel and Stock Location

- Updated dependencies [[`3dbef519d95cf694d06843cb694c0d2abdac2146`](https://github.com/medusajs/medusa/commit/3dbef519d95cf694d06843cb694c0d2abdac2146), [`fcd3e2226ee389e89cc5b03defda9852cf99f624`](https://github.com/medusajs/medusa/commit/fcd3e2226ee389e89cc5b03defda9852cf99f624), [`d00825485f14c1d13123046fdc8a18e9843b16ce`](https://github.com/medusajs/medusa/commit/d00825485f14c1d13123046fdc8a18e9843b16ce), [`65d8d6dc0eae23c7c969664d0c2d127511cc0bd9`](https://github.com/medusajs/medusa/commit/65d8d6dc0eae23c7c969664d0c2d127511cc0bd9), [`3cf430729698c5f62fb6e6d0ebf06ea930981653`](https://github.com/medusajs/medusa/commit/3cf430729698c5f62fb6e6d0ebf06ea930981653), [`3f6425badae771a62c98508f9e6ceab20cee9354`](https://github.com/medusajs/medusa/commit/3f6425badae771a62c98508f9e6ceab20cee9354), [`9822bd930b55f1dfe9429cc3dfc1c2d0d4edc754`](https://github.com/medusajs/medusa/commit/9822bd930b55f1dfe9429cc3dfc1c2d0d4edc754)]:
  - @medusajs/icons@2.5.0
  - @medusajs/ui@4.0.5
  - @medusajs/js-sdk@2.5.0
  - @medusajs/admin-shared@2.5.0

## 2.4.0

### Minor Changes

- [#10757](https://github.com/medusajs/medusa/pull/10757) [`5ff45f27a107da48c943a9c502e15555f66d8722`](https://github.com/medusajs/medusa/commit/5ff45f27a107da48c943a9c502e15555f66d8722) Thanks [@leosin](https://github.com/leosin)! - Added Simplified Chinese (zhCN) translations to admin dashboard

### Patch Changes

- [#10964](https://github.com/medusajs/medusa/pull/10964) [`d4e042e9ad838cfc3b3c83c342afaf76adb281d2`](https://github.com/medusajs/medusa/commit/d4e042e9ad838cfc3b3c83c342afaf76adb281d2) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,js-sdk,types): Remove redundant body for markAsDelivered

- [#11107](https://github.com/medusajs/medusa/pull/11107) [`4eecda5466c4b82eadc7447d4de80f0d2663d668`](https://github.com/medusajs/medusa/commit/4eecda5466c4b82eadc7447d4de80f0d2663d668) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Format i18n schema with Prettier

- [#11058](https://github.com/medusajs/medusa/pull/11058) [`6346836c2d2e9830f60a3e583191555e3f10dd6d`](https://github.com/medusajs/medusa/commit/6346836c2d2e9830f60a3e583191555e3f10dd6d) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(dashboard): Refactor Users table to use the new DataTable block

- [#11074](https://github.com/medusajs/medusa/pull/11074) [`c400719fcc8ae04ba95a15ef9e6f583969e6c0b0`](https://github.com/medusajs/medusa/commit/c400719fcc8ae04ba95a15ef9e6f583969e6c0b0) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Persist variant_rank

- [#11073](https://github.com/medusajs/medusa/pull/11073) [`83c91f118621dd39691bad0d672015a3a80d1cce`](https://github.com/medusajs/medusa/commit/83c91f118621dd39691bad0d672015a3a80d1cce) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Use date util to properly format date in order details view

- [#10981](https://github.com/medusajs/medusa/pull/10981) [`0bef3202f3393ed35bddb7278d51f95ec314fcba`](https://github.com/medusajs/medusa/commit/0bef3202f3393ed35bddb7278d51f95ec314fcba) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Add global errorElement

- [#10024](https://github.com/medusajs/medusa/pull/10024) [`147c0e5a353b57d3a17db3b572334db58c830b3c`](https://github.com/medusajs/medusa/commit/147c0e5a353b57d3a17db3b572334db58c830b3c) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(ui,dashboard): Add new DataTable block

- Updated dependencies [[`7feb004600fdbf8bf32b13695fd7f41229d43b52`](https://github.com/medusajs/medusa/commit/7feb004600fdbf8bf32b13695fd7f41229d43b52), [`d4e042e9ad838cfc3b3c83c342afaf76adb281d2`](https://github.com/medusajs/medusa/commit/d4e042e9ad838cfc3b3c83c342afaf76adb281d2), [`147c0e5a353b57d3a17db3b572334db58c830b3c`](https://github.com/medusajs/medusa/commit/147c0e5a353b57d3a17db3b572334db58c830b3c)]:
  - @medusajs/ui@4.0.4
  - @medusajs/js-sdk@2.4.0
  - @medusajs/admin-shared@2.4.0
  - @medusajs/icons@2.4.0

## 2.3.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.3.1
  - @medusajs/js-sdk@2.3.1
  - @medusajs/icons@2.3.1

## 2.3.0

### Patch Changes

- [#10888](https://github.com/medusajs/medusa/pull/10888) [`1758bfb8d042fa9fc82f23c36ccd61e4a439448e`](https://github.com/medusajs/medusa/commit/1758bfb8d042fa9fc82f23c36ccd61e4a439448e) Thanks [@riqwan](https://github.com/riqwan)! - fix(dashboard, core-flows): improvements to order page on canceled orders

- [#10950](https://github.com/medusajs/medusa/pull/10950) [`5eab9e739919594ae7e7e416942ec93d84b699fd`](https://github.com/medusajs/medusa/commit/5eab9e739919594ae7e7e416942ec93d84b699fd) Thanks [@riqwan](https://github.com/riqwan)! - feat(promotion,dashboard,types,utils,medusa): Add statuses to promotions

- [#10630](https://github.com/medusajs/medusa/pull/10630) [`bc22b81cdf9591912744f448c74d45bcb0f11e0c`](https://github.com/medusajs/medusa/commit/bc22b81cdf9591912744f448c74d45bcb0f11e0c) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(inventory,dashboard,core-flows,js-sdk,types,medusa): Improve inventory management UX

- [#10961](https://github.com/medusajs/medusa/pull/10961) [`2a25b4d95f2b7a4d53138718c94124f47f041b36`](https://github.com/medusajs/medusa/commit/2a25b4d95f2b7a4d53138718c94124f47f041b36) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - chore(icons,dashboard): Pull latest icons and update branch icon in category tree

- Updated dependencies [[`bc22b81cdf9591912744f448c74d45bcb0f11e0c`](https://github.com/medusajs/medusa/commit/bc22b81cdf9591912744f448c74d45bcb0f11e0c), [`2a25b4d95f2b7a4d53138718c94124f47f041b36`](https://github.com/medusajs/medusa/commit/2a25b4d95f2b7a4d53138718c94124f47f041b36)]:
  - @medusajs/js-sdk@2.3.0
  - @medusajs/icons@2.3.0
  - @medusajs/admin-shared@2.3.0

## 2.2.0

### Patch Changes

- [#10667](https://github.com/medusajs/medusa/pull/10667) [`47594192b79fbc798cfaf21821b60673745d1374`](https://github.com/medusajs/medusa/commit/47594192b79fbc798cfaf21821b60673745d1374) Thanks [@riqwan](https://github.com/riqwan)! - feat(dashboard,core-flows,types,utils,medusa,order): Order cancelations will refund payments

- Updated dependencies [[`13ddf27c68fc2831b3661940bc5f27bab23ce8c0`](https://github.com/medusajs/medusa/commit/13ddf27c68fc2831b3661940bc5f27bab23ce8c0), [`f7aaf2c8bb243c8478a943285628ba8eb331feb6`](https://github.com/medusajs/medusa/commit/f7aaf2c8bb243c8478a943285628ba8eb331feb6), [`3253e19b3603adacd913b8cbb3e88c9beb0c931a`](https://github.com/medusajs/medusa/commit/3253e19b3603adacd913b8cbb3e88c9beb0c931a)]:
  - @medusajs/js-sdk@2.2.0
  - @medusajs/icons@2.2.0
  - @medusajs/ui@4.0.3
  - @medusajs/admin-shared@2.2.0

## 2.1.3

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.1.3
  - @medusajs/js-sdk@2.1.3
  - @medusajs/icons@2.1.3

## 2.1.2

### Patch Changes

- [#10579](https://github.com/medusajs/medusa/pull/10579) [`6367bccde88158d524dfa01e5a8123ffa3461c10`](https://github.com/medusajs/medusa/commit/6367bccde88158d524dfa01e5a8123ffa3461c10) Thanks [@riqwan](https://github.com/riqwan)! - feat(medusa, pricing): Cart workflows handle pricing context accurately

- [#10547](https://github.com/medusajs/medusa/pull/10547) [`dc5e73af4d2fe4eed8239660d74af6cd2a0994cd`](https://github.com/medusajs/medusa/commit/dc5e73af4d2fe4eed8239660d74af6cd2a0994cd) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Prevent fulfillment provider modal from rerendering before form submission is complete

- Updated dependencies []:
  - @medusajs/admin-shared@2.1.2
  - @medusajs/js-sdk@2.1.2
  - @medusajs/icons@2.1.2

## 2.1.1

### Patch Changes

- [#10386](https://github.com/medusajs/medusa/pull/10386) [`a1a1e0e789424546443ce195b95f652d081d7b3b`](https://github.com/medusajs/medusa/commit/a1a1e0e789424546443ce195b95f652d081d7b3b) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(dashboard,types): Add UI to manage conditional SO prices

- [#10449](https://github.com/medusajs/medusa/pull/10449) [`16663ec8132e99bac7fbfe2adda542a5294d2384`](https://github.com/medusajs/medusa/commit/16663ec8132e99bac7fbfe2adda542a5294d2384) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,types): Add missing Metadata form for Region domain and fix types

- [#10473](https://github.com/medusajs/medusa/pull/10473) [`7e04091b492c1680fdf5321f512e43b90ba09e12`](https://github.com/medusajs/medusa/commit/7e04091b492c1680fdf5321f512e43b90ba09e12) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Prevent sending off empty string as handle for product category

- [#10193](https://github.com/medusajs/medusa/pull/10193) [`559fc6587aa02cd4f8fbc9e97ff1f1ba094a4b1a`](https://github.com/medusajs/medusa/commit/559fc6587aa02cd4f8fbc9e97ff1f1ba094a4b1a) Thanks [@adrien2p](https://github.com/adrien2p)! - fix(): Deleted default sales channel should be prevented

- [#10481](https://github.com/medusajs/medusa/pull/10481) [`c9a66b19afcfcc626f9e2e4531771dc36f66a65e`](https://github.com/medusajs/medusa/commit/c9a66b19afcfcc626f9e2e4531771dc36f66a65e) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,ui): Bring ConditionBlock in line with design

- [#10523](https://github.com/medusajs/medusa/pull/10523) [`de811879299b2acdb069a195979ac116b890b406`](https://github.com/medusajs/medusa/commit/de811879299b2acdb069a195979ac116b890b406) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Add FE validation for conditional prices

- [#10454](https://github.com/medusajs/medusa/pull/10454) [`2b455b15a65030492b188a8d510ab72748e6c0ee`](https://github.com/medusajs/medusa/commit/2b455b15a65030492b188a8d510ab72748e6c0ee) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Cleanup unsafe accesses to possibly undefined values in order timeline

- [#10457](https://github.com/medusajs/medusa/pull/10457) [`864f53011b892e1ed0abee2e241b662eccef7e6d`](https://github.com/medusajs/medusa/commit/864f53011b892e1ed0abee2e241b662eccef7e6d) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,types): Fix TS errors

- Updated dependencies [[`c9a66b19afcfcc626f9e2e4531771dc36f66a65e`](https://github.com/medusajs/medusa/commit/c9a66b19afcfcc626f9e2e4531771dc36f66a65e)]:
  - @medusajs/ui@4.0.2
  - @medusajs/admin-shared@2.1.1
  - @medusajs/js-sdk@2.1.1
  - @medusajs/icons@2.1.1

## 2.1.0

### Patch Changes

- [#10416](https://github.com/medusajs/medusa/pull/10416) [`18583ed56725b1faa8b19f7e46e8bc0a59dec33c`](https://github.com/medusajs/medusa/commit/18583ed56725b1faa8b19f7e46e8bc0a59dec33c) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Fix broken number input in adjust inventory form

- [#10412](https://github.com/medusajs/medusa/pull/10412) [`e8f4f7ea2ba33a747a61a13537e073c82a56d29e`](https://github.com/medusajs/medusa/commit/e8f4f7ea2ba33a747a61a13537e073c82a56d29e) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Add default value to inventory item combobox

- [#10422](https://github.com/medusajs/medusa/pull/10422) [`a5c8cc992ce9f1dbed6b30048f99fa5bae4af05a`](https://github.com/medusajs/medusa/commit/a5c8cc992ce9f1dbed6b30048f99fa5bae4af05a) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Prevent language ptBR from breaking dashboard

- [#10431](https://github.com/medusajs/medusa/pull/10431) [`3d5ca155e303548853ba5ca9e6b3d37ce477823f`](https://github.com/medusajs/medusa/commit/3d5ca155e303548853ba5ca9e6b3d37ce477823f) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Prevent order details page from crashing on no region

- [#10430](https://github.com/medusajs/medusa/pull/10430) [`c6f955f0b51a795b4f6a1aeaa1de36205d2d32e5`](https://github.com/medusajs/medusa/commit/c6f955f0b51a795b4f6a1aeaa1de36205d2d32e5) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Add Shipping Profile metadata route

- Updated dependencies [[`94f6265dfc074969f2f141a19f2fc33a6ab96af1`](https://github.com/medusajs/medusa/commit/94f6265dfc074969f2f141a19f2fc33a6ab96af1)]:
  - @medusajs/icons@2.1.0
  - @medusajs/admin-shared@2.1.0
  - @medusajs/js-sdk@2.1.0

## 2.0.7

### Patch Changes

- [#10188](https://github.com/medusajs/medusa/pull/10188) [`ade1545207a4f45c138a785688c625fae797b694`](https://github.com/medusajs/medusa/commit/ade1545207a4f45c138a785688c625fae797b694) Thanks [@DanSilva41](https://github.com/DanSilva41)! - feat(dashboard): Add ptBR i18n

- [#10312](https://github.com/medusajs/medusa/pull/10312) [`2edc2fe19b6afae41e3b6945b7abfbd8e3fa6e5c`](https://github.com/medusajs/medusa/commit/2edc2fe19b6afae41e3b6945b7abfbd8e3fa6e5c) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Prevent product metadata form from throwing an error

- [#10261](https://github.com/medusajs/medusa/pull/10261) [`da536aba244e46a81b2237f782be71c8d2d54802`](https://github.com/medusajs/medusa/commit/da536aba244e46a81b2237f782be71c8d2d54802) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Truncate long product organization tags

- [#10234](https://github.com/medusajs/medusa/pull/10234) [`3ab056e572c2391bc66e58fb515d033f5024da1e`](https://github.com/medusajs/medusa/commit/3ab056e572c2391bc66e58fb515d033f5024da1e) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(dashboard): Allow setting a tooltip for disabled action items

- [#10285](https://github.com/medusajs/medusa/pull/10285) [`344a6c9ea05a1d59a3a7de5282ae7ecda141d6ae`](https://github.com/medusajs/medusa/commit/344a6c9ea05a1d59a3a7de5282ae7ecda141d6ae) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Add Metadata form to Variant page

- Updated dependencies []:
  - @medusajs/admin-shared@2.0.7
  - @medusajs/js-sdk@2.0.7
  - @medusajs/icons@2.0.7

## 2.0.6

### Patch Changes

- [#10254](https://github.com/medusajs/medusa/pull/10254) [`c28d0db1647a5c8edaf0ba0faba6426e8a740399`](https://github.com/medusajs/medusa/commit/c28d0db1647a5c8edaf0ba0faba6426e8a740399) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(product,dashboard): Avoid duplicating images

- Updated dependencies []:
  - @medusajs/admin-shared@2.0.6
  - @medusajs/js-sdk@2.0.6
  - @medusajs/icons@2.0.6

## 2.0.5

### Patch Changes

- [#10117](https://github.com/medusajs/medusa/pull/10117) [`8ed3d87c23c5b9e23d225f5463e3ab11abd5b6a0`](https://github.com/medusajs/medusa/commit/8ed3d87c23c5b9e23d225f5463e3ab11abd5b6a0) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Add missing inventory_item.list.\* widgets

- [#10079](https://github.com/medusajs/medusa/pull/10079) [`493d242c1259cdc68ecdce5f0f9d7885cbd67094`](https://github.com/medusajs/medusa/commit/493d242c1259cdc68ecdce5f0f9d7885cbd67094) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Ensure Breadcrumbs don't display stale data

- [#10187](https://github.com/medusajs/medusa/pull/10187) [`1659c9be5d3ace1bed9f3a6e7206fe54e60645c0`](https://github.com/medusajs/medusa/commit/1659c9be5d3ace1bed9f3a6e7206fe54e60645c0) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - feat(dashboard): Allow re-ordering product images

- [#10098](https://github.com/medusajs/medusa/pull/10098) [`a153bc477c421cd3cfc6f2cb7e30f2f3661f5922`](https://github.com/medusajs/medusa/commit/a153bc477c421cd3cfc6f2cb7e30f2f3661f5922) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(admin-shared,dashboard): Add missing Injection Zones and remove unused zones"

- [#10082](https://github.com/medusajs/medusa/pull/10082) [`dea86d8c8774d5badadefbc92352d5145245a22f`](https://github.com/medusajs/medusa/commit/dea86d8c8774d5badadefbc92352d5145245a22f) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Fix active nav link styling for built-in routes

- [#10213](https://github.com/medusajs/medusa/pull/10213) [`60b13c191ed8164951e4743f19e1cdc1efd3b5fc`](https://github.com/medusajs/medusa/commit/60b13c191ed8164951e4743f19e1cdc1efd3b5fc) Thanks [@ederwii](https://github.com/ederwii)! - feat(dashboard): Add Spanish i18n

- Updated dependencies [[`6680f69588332e25e6be2115248dd72fe18334b7`](https://github.com/medusajs/medusa/commit/6680f69588332e25e6be2115248dd72fe18334b7), [`a153bc477c421cd3cfc6f2cb7e30f2f3661f5922`](https://github.com/medusajs/medusa/commit/a153bc477c421cd3cfc6f2cb7e30f2f3661f5922), [`d6ff8d7aa16fe83a6cb15e9cc46360316625189e`](https://github.com/medusajs/medusa/commit/d6ff8d7aa16fe83a6cb15e9cc46360316625189e)]:
  - @medusajs/js-sdk@2.0.5
  - @medusajs/admin-shared@2.0.5
  - @medusajs/icons@2.0.5

## 2.0.4

### Patch Changes

- [#10029](https://github.com/medusajs/medusa/pull/10029) [`904f0926f16737abe0a51a4fce8e5b0b8a377321`](https://github.com/medusajs/medusa/commit/904f0926f16737abe0a51a4fce8e5b0b8a377321) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Fix query key for product details and load product variant data correctly

- [#9770](https://github.com/medusajs/medusa/pull/9770) [`5c22c57cb8f549c9b16829ab313eb954339b1f6a`](https://github.com/medusajs/medusa/commit/5c22c57cb8f549c9b16829ab313eb954339b1f6a) Thanks [@nexthis](https://github.com/nexthis)! - feat(dashboard): Add Polish translation of admin dashboard

- Updated dependencies []:
  - @medusajs/admin-shared@2.0.4
  - @medusajs/js-sdk@2.0.4
  - @medusajs/icons@2.0.4

## 2.0.3

### Patch Changes

- Updated dependencies []:
  - @medusajs/admin-shared@2.0.3
  - @medusajs/js-sdk@2.0.3
  - @medusajs/icons@2.0.3

## 2.0.2

### Patch Changes

- [#9947](https://github.com/medusajs/medusa/pull/9947) [`b3cbc160eb94025402b5a0ef21653c207bbe8ccd`](https://github.com/medusajs/medusa/commit/b3cbc160eb94025402b5a0ef21653c207bbe8ccd) Thanks [@sradevski](https://github.com/sradevski)! - fix: Default to a relative path for backend URL in admin

- Updated dependencies [[`30edc8fa40ff5ed6ecc8c55f555f9d975df497f5`](https://github.com/medusajs/medusa/commit/30edc8fa40ff5ed6ecc8c55f555f9d975df497f5)]:
  - @medusajs/js-sdk@2.0.2
  - @medusajs/admin-shared@2.0.2
  - @medusajs/icons@2.0.2

## 2.0.1

### Patch Changes

- [#9757](https://github.com/medusajs/medusa/pull/9757) [`e0870731213d353d2d718ba0b600ce8c08add14a`](https://github.com/medusajs/medusa/commit/e0870731213d353d2d718ba0b600ce8c08add14a) Thanks [@adrien2p](https://github.com/adrien2p)! - fix(dashboard): Workflow executions

- [#9725](https://github.com/medusajs/medusa/pull/9725) [`7b6793f846a36289fe8cdfd501401b1d993d9eff`](https://github.com/medusajs/medusa/commit/7b6793f846a36289fe8cdfd501401b1d993d9eff) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard): Prevent nested UI Routes from re-using parent component

- [#9775](https://github.com/medusajs/medusa/pull/9775) [`59e6747800133e091d20c2c167f600981abc5c0d`](https://github.com/medusajs/medusa/commit/59e6747800133e091d20c2c167f600981abc5c0d) Thanks [@kasperkristensen](https://github.com/kasperkristensen)! - fix(dashboard,ui): DateFilter should remain open

- Updated dependencies [[`59e6747800133e091d20c2c167f600981abc5c0d`](https://github.com/medusajs/medusa/commit/59e6747800133e091d20c2c167f600981abc5c0d)]:
  - @medusajs/ui@4.0.1
  - @medusajs/admin-shared@2.0.1
  - @medusajs/js-sdk@2.0.1
  - @medusajs/icons@2.0.1

## 2.0.0

### Major Changes

- [#7341](https://github.com/medusajs/medusa/pull/7341) [`2e42e053d4c9d5445d227bdc268c66713aad8e2e`](https://github.com/medusajs/medusa/commit/2e42e053d4c9d5445d227bdc268c66713aad8e2e) Thanks [@olivermrbl](https://github.com/olivermrbl)! - chore: Medusa 2.0

### Patch Changes

- Updated dependencies [[`2e42e053d4c9d5445d227bdc268c66713aad8e2e`](https://github.com/medusajs/medusa/commit/2e42e053d4c9d5445d227bdc268c66713aad8e2e)]:
  - @medusajs/icons@2.0.0
  - @medusajs/ui@4.0.0
  - @medusajs/js-sdk@2.0.0
  - @medusajs/admin-shared@2.0.0
