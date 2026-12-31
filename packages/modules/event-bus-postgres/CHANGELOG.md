# @medusajs/event-bus-postgres

## 2.25.10

### Patch Changes

- Updated dependencies [[`c47a09a`](https://github.com/medusajs/medusa/commit/c47a09ab83e4ad3346882f008cb3e3b70e8c7651), [`89f1f63`](https://github.com/medusajs/medusa/commit/89f1f6352f7e131e6bd82ae6c59a75a9227c8125)]:
  - @medusajs/framework@2.25.10

## 2.25.9

### Patch Changes

- Updated dependencies [[`434088c`](https://github.com/medusajs/medusa/commit/434088ca0e08a1603e2f34beaf9711dca83e7eb9), [`087555d`](https://github.com/medusajs/medusa/commit/087555d2b042a8fff1edd8a28303c2251bb4a417)]:
  - @medusajs/framework@2.25.9

## 2.25.8

### Patch Changes

- Updated dependencies [[`a5e38a8`](https://github.com/medusajs/medusa/commit/a5e38a89181971527bf720a131c1626c0a95b712)]:
  - @medusajs/framework@2.25.8

## 2.25.7

### Patch Changes

- Updated dependencies [[`515b98f`](https://github.com/medusajs/medusa/commit/515b98f0811836d2be285149faf7f3c7e456686b), [`0ffc7a5`](https://github.com/medusajs/medusa/commit/0ffc7a592fd2d63f38f2b6b4678fb586bcb8fe9e)]:
  - @medusajs/framework@2.25.7

## 2.25.6

### Patch Changes

- [#18572](https://github.com/medusajs/medusa/pull/18572) [`1405d3d`](https://github.com/medusajs/medusa/commit/1405d3df4ba82d04732b9192aeda8a1492996e1b) Thanks [@sradevski](https://github.com/sradevski)! - fix(medusa,payment,event-bus-postgres): remove failed payment webhooks from Redis

- Updated dependencies []:
  - @medusajs/framework@2.25.6

## 2.25.5

### Patch Changes

- [#18539](https://github.com/medusajs/medusa/pull/18539) [`eedbb55`](https://github.com/medusajs/medusa/commit/eedbb5545edb8f321c649e4ae2f3012d473555de) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,medusa,core-flows,js-sdk,types,dashboard,admin-shared): add a `deliveredRetentionMinutes` option that keeps delivered events for a number of minutes, a `deleteOnDelivery` emit option, and a list of delivered events in the admin

- Updated dependencies []:
  - @medusajs/framework@2.25.5

## 2.25.4

### Patch Changes

- [#18393](https://github.com/medusajs/medusa/pull/18393) [`992afec`](https://github.com/medusajs/medusa/commit/992afec0180cb15b5135a6ff84c0fbb2512736e9) Thanks [@sradevski](https://github.com/sradevski)! - feat(types,core-flows,event-bus-postgres,event-bus-redis): deliver the events of an ordering key one at a time, in order, on the Postgres event bus

- [#18476](https://github.com/medusajs/medusa/pull/18476) [`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,medusa,core-flows,js-sdk,types,utils,framework,rbac,dashboard,admin-shared): add an Events page to the admin to view, retry and discard failed events, and to see the queue and subscribers

- Updated dependencies [[`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3)]:
  - @medusajs/framework@2.25.4

## 2.25.3

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.25.3

## 2.25.2

### Patch Changes

- [#18418](https://github.com/medusajs/medusa/pull/18418) [`12084b9`](https://github.com/medusajs/medusa/commit/12084b9ecf3dee4d3767b5ef2e9ffd56c8687f93) Thanks [@sradevski](https://github.com/sradevski)! - docs(event-bus-postgres,event-bus-redis,event-bus-local): document how the event bus providers differ, held by a shared contract test suite

- [#18417](https://github.com/medusajs/medusa/pull/18417) [`1ff3d55`](https://github.com/medusajs/medusa/commit/1ff3d554a848397de2a4bba898e3e7c3bdf027fc) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,utils,types,workflows,test-utils): add idle mode, Redis wake-ups, a separate-database mode and metrics to the Postgres event bus, sharing the dispatcher pool and Redis notifier with the workflow engine, and mark generated subscriber ids on their descriptors

- [#18392](https://github.com/medusajs/medusa/pull/18392) [`4ec5649`](https://github.com/medusajs/medusa/commit/4ec5649cb30818b38e4d5b0edc9704cb56a1230e) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres): support delay, priority, deduplication and grouped events, as the Redis provider does

- [#18383](https://github.com/medusajs/medusa/pull/18383) [`351590b`](https://github.com/medusajs/medusa/commit/351590bd735c35abdb756cbd0cebb2623de5d074) Thanks [@sradevski](https://github.com/sradevski)! - feat(event-bus-postgres,medusa): add a Postgres event bus provider with at-least-once delivery, retries of only the failed subscribers, dead letters and bounded crash redelivery

- Updated dependencies [[`dfd9920`](https://github.com/medusajs/medusa/commit/dfd9920a91392a1d6df42d0920f9d56def6c579f), [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43), [`22faccd`](https://github.com/medusajs/medusa/commit/22faccdf2feafb8b7d7a84fdc41019dc51fec174)]:
  - @medusajs/framework@2.25.2
