# @medusajs/event-bus-postgres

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
