# @medusajs/search

## 2.25.10

### Patch Changes

- Updated dependencies [[`c47a09a`](https://github.com/medusajs/medusa/commit/c47a09ab83e4ad3346882f008cb3e3b70e8c7651), [`89f1f63`](https://github.com/medusajs/medusa/commit/89f1f6352f7e131e6bd82ae6c59a75a9227c8125)]:
  - @medusajs/framework@2.25.10
  - @medusajs/oidc@2.25.10

## 2.25.9

### Patch Changes

- Updated dependencies [[`434088c`](https://github.com/medusajs/medusa/commit/434088ca0e08a1603e2f34beaf9711dca83e7eb9), [`087555d`](https://github.com/medusajs/medusa/commit/087555d2b042a8fff1edd8a28303c2251bb4a417)]:
  - @medusajs/framework@2.25.9
  - @medusajs/oidc@2.25.9

## 2.25.8

### Patch Changes

- Updated dependencies [[`a5e38a8`](https://github.com/medusajs/medusa/commit/a5e38a89181971527bf720a131c1626c0a95b712)]:
  - @medusajs/framework@2.25.8
  - @medusajs/oidc@2.25.8

## 2.25.7

### Patch Changes

- [#18596](https://github.com/medusajs/medusa/pull/18596) [`d9a53bf`](https://github.com/medusajs/medusa/commit/d9a53bfc7873af079ff78241b48940aa39298079) Thanks [@medusa-os-bot](https://github.com/apps/medusa-os-bot)! - fix(search): keep updates made during a reindex swap in the new index version

- Updated dependencies [[`515b98f`](https://github.com/medusajs/medusa/commit/515b98f0811836d2be285149faf7f3c7e456686b), [`0ffc7a5`](https://github.com/medusajs/medusa/commit/0ffc7a592fd2d63f38f2b6b4678fb586bcb8fe9e)]:
  - @medusajs/framework@2.25.7
  - @medusajs/oidc@2.25.7

## 2.25.6

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.25.6
  - @medusajs/oidc@2.25.6

## 2.25.5

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.25.5
  - @medusajs/oidc@2.25.5

## 2.25.4

### Patch Changes

- Updated dependencies [[`3d67b96`](https://github.com/medusajs/medusa/commit/3d67b96e0491b29b73305696031ef396fc066db3)]:
  - @medusajs/framework@2.25.4
  - @medusajs/oidc@2.25.4

## 2.25.3

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.25.3
  - @medusajs/oidc@2.25.3

## 2.25.2

### Patch Changes

- Updated dependencies [[`dfd9920`](https://github.com/medusajs/medusa/commit/dfd9920a91392a1d6df42d0920f9d56def6c579f), [`4b13a9a`](https://github.com/medusajs/medusa/commit/4b13a9a84234a5995aa40be01ff5a32838d98f43), [`22faccd`](https://github.com/medusajs/medusa/commit/22faccdf2feafb8b7d7a84fdc41019dc51fec174)]:
  - @medusajs/framework@2.25.2
  - @medusajs/oidc@2.25.2

## 2.25.1

### Patch Changes

- Updated dependencies [[`b13a740`](https://github.com/medusajs/medusa/commit/b13a74056df23ba6b145ebd3feae3c1202137d63)]:
  - @medusajs/framework@2.25.1
  - @medusajs/oidc@2.25.1

## 2.25.0

### Patch Changes

- Updated dependencies [[`63e0721`](https://github.com/medusajs/medusa/commit/63e07212b09f07b09518ce0b35914c426714f165), [`6533f17`](https://github.com/medusajs/medusa/commit/6533f172fd8bac53bde439bf97c996fb16230b61)]:
  - @medusajs/framework@2.25.0
  - @medusajs/oidc@2.25.0

## 2.24.3

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.24.3
  - @medusajs/oidc@2.24.3

## 2.24.2

### Patch Changes

- Updated dependencies [[`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2), [`ab63d94`](https://github.com/medusajs/medusa/commit/ab63d94fd10ce2307eb26f1ef17dd465e93bcfe2)]:
  - @medusajs/framework@2.24.2
  - @medusajs/oidc@2.24.2

## 2.24.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.24.1
  - @medusajs/oidc@2.24.1

## 2.24.0

### Patch Changes

- [#18180](https://github.com/medusajs/medusa/pull/18180) [`31262d7`](https://github.com/medusajs/medusa/commit/31262d7e096225d0e90730b49733921869685db0) Thanks [@srindom](https://github.com/srindom)! - feat(search,payment,notification,audit,auth,utils): Medusa Cloud providers send a Medusa OIDC token from `@medusajs/oidc` when they have an endpoint but no API key, the Cloud login sends it as a client assertion when it has no secret, and with a token configured, search and payments default to Medusa Cloud's hostnames

- [#18206](https://github.com/medusajs/medusa/pull/18206) [`b574d77`](https://github.com/medusajs/medusa/commit/b574d7764ecb390eb2e9f686ffeaea09b522281d) Thanks [@NicolasGorga](https://github.com/NicolasGorga)! - feat(search,types,dashboard): show when each search index was last synced

- [#18236](https://github.com/medusajs/medusa/pull/18236) [`e8f592f`](https://github.com/medusajs/medusa/commit/e8f592fa5a263e9265c168771eea83aad07ed243) Thanks [@sradevski](https://github.com/sradevski)! - feat(search): compute Medusa Cloud stats facets with Min, Max, and Avg aggregates in one query, and highlight words matched through typo tolerance

- Updated dependencies [[`7cd97df`](https://github.com/medusajs/medusa/commit/7cd97df2acc32c3cb416ac2a2aab1ef8b0242f68), [`868f5ff`](https://github.com/medusajs/medusa/commit/868f5ff1c94f7d122334eca03684650dc46f96aa), [`cdddf6e`](https://github.com/medusajs/medusa/commit/cdddf6eb215225ddaa5ba5b297ea3194135054db), [`faa67a3`](https://github.com/medusajs/medusa/commit/faa67a3f254bba0f50b3dba5e1758c5b8306d4d4), [`42141ae`](https://github.com/medusajs/medusa/commit/42141aec20db42bd1b963c4d995f4d013c54bf09), [`f3d5606`](https://github.com/medusajs/medusa/commit/f3d5606e1913720219ac1c0d8cbf151763ffe78b), [`4459b7d`](https://github.com/medusajs/medusa/commit/4459b7dfc838ecc7a56304286ad3057a0dd7fc40), [`8de7bbd`](https://github.com/medusajs/medusa/commit/8de7bbd8e36f9e79663e9304873be9843caf89f0), [`249ae92`](https://github.com/medusajs/medusa/commit/249ae929984b457787ab9b7f9b6a0ec6d92c170d)]:
  - @medusajs/framework@2.24.0
  - @medusajs/oidc@2.24.0

## 2.23.2

### Patch Changes

- [#18116](https://github.com/medusajs/medusa/pull/18116) [`427722f`](https://github.com/medusajs/medusa/commit/427722fa4b611495659ae7fc29db69217738e7ed) Thanks [@sradevski](https://github.com/sradevski)! - feat(search,utils,types): add a `seed_on_start` option to the Search Module, set to `false` on Medusa Cloud by `MEDUSA_CLOUD_SEARCH_SEED_ON_START=false`

- Updated dependencies [[`3ee8737`](https://github.com/medusajs/medusa/commit/3ee87372b1595ed7084bc8858e2bc30936d55d5e), [`acd86ea`](https://github.com/medusajs/medusa/commit/acd86eaec7670d6ab72dfca94a2850e14e68fc07), [`91ee68c`](https://github.com/medusajs/medusa/commit/91ee68c3aaf78ed7fddd8eaa7828a944b2096317), [`0b525be`](https://github.com/medusajs/medusa/commit/0b525bed4665d255fbea4928f8d8f2bc4e411ddf), [`2055da4`](https://github.com/medusajs/medusa/commit/2055da4a7b373df1433a35abbf863a9defec2d0c)]:
  - @medusajs/framework@2.23.2

## 2.23.1

### Patch Changes

- Updated dependencies [[`9ae9e32`](https://github.com/medusajs/medusa/commit/9ae9e32ca558d3a7985f2ec8f655ac182276a450)]:
  - @medusajs/framework@2.23.1

## 2.23.0

### Patch Changes

- Updated dependencies [[`00516a1`](https://github.com/medusajs/medusa/commit/00516a135a621293c224594378122d2e2e070c3a), [`542caef`](https://github.com/medusajs/medusa/commit/542caefc231959d2f98fefcea4291521b9aef94a), [`00516a1`](https://github.com/medusajs/medusa/commit/00516a135a621293c224594378122d2e2e070c3a), [`45ab5b6`](https://github.com/medusajs/medusa/commit/45ab5b68c954ea7c000952a5e3263c60deadfa99), [`2086f3d`](https://github.com/medusajs/medusa/commit/2086f3d573a1357815007c53f6a842227731898f), [`6d76b3b`](https://github.com/medusajs/medusa/commit/6d76b3b55154896d732d4f8ac6fc948bd36d958c), [`840b266`](https://github.com/medusajs/medusa/commit/840b266aaff7fa425a59a28fe154e7aef8409f50), [`750659a`](https://github.com/medusajs/medusa/commit/750659aff00ee82bcdf232754a2c4010aed0fad2)]:
  - @medusajs/framework@2.23.0

## 2.22.7

### Patch Changes

- Updated dependencies [[`3d9104d`](https://github.com/medusajs/medusa/commit/3d9104d131aa56e2490d14e3ed804d93592305fa), [`b810334`](https://github.com/medusajs/medusa/commit/b810334cbf0c0ba3a401d82182ef06f2432e2716), [`beca252`](https://github.com/medusajs/medusa/commit/beca2525ebb9298caa9d7ad2266c12961b3470af), [`48b6d2d`](https://github.com/medusajs/medusa/commit/48b6d2d42089f8f4ba846a30a84f2031eca34b0f), [`db78b61`](https://github.com/medusajs/medusa/commit/db78b61eb2e74218436fe96222f01b93d23dc895), [`beca252`](https://github.com/medusajs/medusa/commit/beca2525ebb9298caa9d7ad2266c12961b3470af), [`afd2820`](https://github.com/medusajs/medusa/commit/afd2820e0ff11193144a8de0e8ee7959784d157c)]:
  - @medusajs/framework@2.22.7

## 2.22.6

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.22.6

## 2.22.5

### Patch Changes

- Updated dependencies [[`7dd3c28`](https://github.com/medusajs/medusa/commit/7dd3c28fba6b74aaab84612b696cab597e12c667)]:
  - @medusajs/framework@2.22.5

## 2.22.4

### Patch Changes

- Updated dependencies [[`3a0cbbb`](https://github.com/medusajs/medusa/commit/3a0cbbb89ff547928a5a98365a4beab16bd57d6f), [`3d85f84`](https://github.com/medusajs/medusa/commit/3d85f848e2f01422efc1e4a8b37e6441fc3f7cc5)]:
  - @medusajs/framework@2.22.4

## 2.22.3

### Patch Changes

- [#17618](https://github.com/medusajs/medusa/pull/17618) [`385c4ff`](https://github.com/medusajs/medusa/commit/385c4ff75f4fada544b6384779a0ede21b66c741) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: update jest to v30.5.2 and use the `--testPathPatterns` flag in test scripts

- Updated dependencies [[`9692b99`](https://github.com/medusajs/medusa/commit/9692b996485e6fc6e7cb7f6d18ab730962b9727e), [`2e0d8ae`](https://github.com/medusajs/medusa/commit/2e0d8ae841c64f6c896886153269fe31a6b5d51d), [`385c4ff`](https://github.com/medusajs/medusa/commit/385c4ff75f4fada544b6384779a0ede21b66c741), [`2276c84`](https://github.com/medusajs/medusa/commit/2276c84d47d0d6dc078a6eea2350b9d097a0231b), [`a6a4254`](https://github.com/medusajs/medusa/commit/a6a4254fb804ae671b778df15c1a5977826930b8)]:
  - @medusajs/framework@2.22.3

## 2.22.2

### Patch Changes

- [#17540](https://github.com/medusajs/medusa/pull/17540) [`56ea83b`](https://github.com/medusajs/medusa/commit/56ea83b5ade4683256956316395f6e9f2b74e965) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): return empty results for Cloud indexes with no documents, report rejected queries as invalid data, and keep typo tolerance for queries with short words

- [#17540](https://github.com/medusajs/medusa/pull/17540) [`56ea83b`](https://github.com/medusajs/medusa/commit/56ea83b5ade4683256956316395f6e9f2b74e965) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): page Cloud search results with offset and pack the total count and stats facet aggregations into one query

- Updated dependencies [[`ca881e5`](https://github.com/medusajs/medusa/commit/ca881e5e758c49cfcbac4130d7e626dc06f439a6), [`9d55082`](https://github.com/medusajs/medusa/commit/9d55082bf9706e45b148100808f4d4550b9105bc), [`26e5807`](https://github.com/medusajs/medusa/commit/26e58070c1661c14aedc02ee6cfb0b2bb28d497b), [`52caddd`](https://github.com/medusajs/medusa/commit/52cadddcf34fdbbc70be34aecd036d6885e8fa5d)]:
  - @medusajs/framework@2.22.2

## 2.22.1

### Patch Changes

- Updated dependencies []:
  - @medusajs/framework@2.22.1

## 2.22.0

### Minor Changes

- [#17089](https://github.com/medusajs/medusa/pull/17089) [`d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a`](https://github.com/medusajs/medusa/commit/d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: drop Node.js 20 support and require Node.js v22.22.0 or later

### Patch Changes

- [#17102](https://github.com/medusajs/medusa/pull/17102) [`b561a37343f4132d0f3a243e7722260797c3cf85`](https://github.com/medusajs/medusa/commit/b561a37343f4132d0f3a243e7722260797c3cf85) Thanks [@sradevski](https://github.com/sradevski)! - feat(search): allow replacing the transport of the Medusa Cloud search provider

- [#17382](https://github.com/medusajs/medusa/pull/17382) [`1db74006ede40300afe64970024688a1a9c2a936`](https://github.com/medusajs/medusa/commit/1db74006ede40300afe64970024688a1a9c2a936) Thanks [@shahednasser](https://github.com/shahednasser)! - chore: ship AGENTS.md in published packages and add agent discovery fields to package.json

- Updated dependencies [[`d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a`](https://github.com/medusajs/medusa/commit/d249d29ddef76d0bde0b68899b9fe5f9faa1ef6a), [`14499a2e9309d653c0e4ec6aec3f88079751b4d2`](https://github.com/medusajs/medusa/commit/14499a2e9309d653c0e4ec6aec3f88079751b4d2), [`44db0ca6357ab4d4681a8004e869fde339c3117a`](https://github.com/medusajs/medusa/commit/44db0ca6357ab4d4681a8004e869fde339c3117a), [`1db74006ede40300afe64970024688a1a9c2a936`](https://github.com/medusajs/medusa/commit/1db74006ede40300afe64970024688a1a9c2a936)]:
  - @medusajs/framework@2.22.0

## 2.21.2

### Patch Changes

- [#16928](https://github.com/medusajs/medusa/pull/16928) [`494745b8e6b63024e1b7741fe95caa4d03b464b0`](https://github.com/medusajs/medusa/commit/494745b8e6b63024e1b7741fe95caa4d03b464b0) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): count distinct values instead of documents for deduplicated Medusa Cloud searches, and reject deduplicating by an unknown or array field

- [#16966](https://github.com/medusajs/medusa/pull/16966) [`aff9d3e847f254bfa36c55c9daa4d6261a4b8e23`](https://github.com/medusajs/medusa/commit/aff9d3e847f254bfa36c55c9daa4d6261a4b8e23) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): stop the active version cache from undoing an index flip. Setting or invalidating an entry now waits for a refresh in flight to land first, so a refresh that read the database before the flip can no longer drop or roll it back

- [#16930](https://github.com/medusajs/medusa/pull/16930) [`08f73ec78e17a3a5b6db112290e28f8b3ed79ef6`](https://github.com/medusajs/medusa/commit/08f73ec78e17a3a5b6db112290e28f8b3ed79ef6) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): stop search index versions from piling up. A reindex drops the versions earlier failed or interrupted rebuilds left above the active one, and a swap drops every version below the new active one except its predecessor, instead of leaving them until the next build

- Updated dependencies []:
  - @medusajs/framework@2.21.2

## 2.21.1

### Patch Changes

- [#16834](https://github.com/medusajs/medusa/pull/16834) [`ad0e98df856f71872c2f1e7c3b5983cfa37d4d51`](https://github.com/medusajs/medusa/commit/ad0e98df856f71872c2f1e7c3b5983cfa37d4d51) Thanks [@sradevski](https://github.com/sradevski)! - Improve how a basic-auth URL is parsed for search

- [#16889](https://github.com/medusajs/medusa/pull/16889) [`414f04ae69012858a6c935972a93d0fdd9a25b33`](https://github.com/medusajs/medusa/commit/414f04ae69012858a6c935972a93d0fdd9a25b33) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): send writes to the version that currently serves reads

  Which physical index backs a logical index is cached per process, and only the
  process performing a swap updated its own copy. Another process kept resolving
  the retired version, so its writes landed somewhere nothing reads and were lost
  once that version was cleaned up. Writes now resolve the active version fresh,
  and a read whose cached version has since been dropped resolves again instead of
  failing.

  Also fixes the background refresh latching off after a single failure, which
  pinned a process to a stale version until the hard TTL expired. That TTL is now
  2 minutes rather than 10.

- [#16801](https://github.com/medusajs/medusa/pull/16801) [`6498af41624810de111da30a8c9c90d1a7ef820e`](https://github.com/medusajs/medusa/commit/6498af41624810de111da30a8c9c90d1a7ef820e) Thanks [@sradevski](https://github.com/sradevski)! - feat(search): back off and retry when the search engine rate limits a seed

- [#16796](https://github.com/medusajs/medusa/pull/16796) [`989e83d74d19bdbe4cde290c23aea5a0693ad9e8`](https://github.com/medusajs/medusa/commit/989e83d74d19bdbe4cde290c23aea5a0693ad9e8) Thanks [@sradevski](https://github.com/sradevski)! - fix(search): resume a failed seed from where it stopped instead of rebuilding from scratch

- [#16868](https://github.com/medusajs/medusa/pull/16868) [`7a0cb956645aef3ed13a20c18fc3faf8961ca535`](https://github.com/medusajs/medusa/commit/7a0cb956645aef3ed13a20c18fc3faf8961ca535) Thanks [@sradevski](https://github.com/sradevski)! - feat(medusa,search,types): drop search indexes no definition declares any more

  `db:migrate` now plans a `drop` for every search index left without a definition,
  the way it already plans deletions for removed links. It asks which ones to drop
  before touching them; `--execute-all-search` drops them all without prompting and
  `--execute-safe-search` leaves them alone, mirroring the link flags. Unattended
  runs with neither flag skip the drops rather than hang on a prompt.

- [#16894](https://github.com/medusajs/medusa/pull/16894) [`854a42c10f14735785fccf74b2f0b53b3b46204f`](https://github.com/medusajs/medusa/commit/854a42c10f14735785fccf74b2f0b53b3b46204f) Thanks [@sradevski](https://github.com/sradevski)! - feat(medusa,search,core-flows,types,js-sdk,dashboard): delete a search index and everything built for it

  `DELETE /admin/search-indexes/:id` drops every physical index ever built for an
  index, along with its versions and sync history, so the next migration recreates
  it from scratch at version 1. Useful when an index' physical state has drifted
  past what a reindex can repair.

  Available as `searchModuleService.deleteIndex`, `deleteSearchIndexWorkflow`,
  `sdk.admin.search.deleteIndex`, and a confirmed action in the admin dashboard.

- Updated dependencies [[`c000d377f1a90d14bcda41500b1ed5bc2734902e`](https://github.com/medusajs/medusa/commit/c000d377f1a90d14bcda41500b1ed5bc2734902e)]:
  - @medusajs/framework@2.21.1

## 2.21.0

### Patch Changes

- [#16762](https://github.com/medusajs/medusa/pull/16762) [`cbd48e2e0169ef9c016fb25703ae08d70827ff34`](https://github.com/medusajs/medusa/commit/cbd48e2e0169ef9c016fb25703ae08d70827ff34) Thanks [@sradevski](https://github.com/sradevski)! - Add search helpers for better DX

- Updated dependencies [[`e9d1f84dbfacd35d7787d1af03215a6ae5a176d8`](https://github.com/medusajs/medusa/commit/e9d1f84dbfacd35d7787d1af03215a6ae5a176d8), [`a4c0a845e8b3a7a5acfaacbb0c093cd539ac713b`](https://github.com/medusajs/medusa/commit/a4c0a845e8b3a7a5acfaacbb0c093cd539ac713b), [`c8701e77534f7b615c8b86814f8d5789c0104382`](https://github.com/medusajs/medusa/commit/c8701e77534f7b615c8b86814f8d5789c0104382), [`df8c278d615229436be5b299ebdc76a576695fc3`](https://github.com/medusajs/medusa/commit/df8c278d615229436be5b299ebdc76a576695fc3)]:
  - @medusajs/framework@2.21.0

## 2.20.1

### Patch Changes

- [#16703](https://github.com/medusajs/medusa/pull/16703) [`75c26e85f3bebc0c921064e9aa37987a76cc24ae`](https://github.com/medusajs/medusa/commit/75c26e85f3bebc0c921064e9aa37987a76cc24ae) Thanks [@sradevski](https://github.com/sradevski)! - Remove correlated flag on search until supported

- Updated dependencies [[`f373c17dd60cb1e7df1d0c70db31d516d2a0cb4f`](https://github.com/medusajs/medusa/commit/f373c17dd60cb1e7df1d0c70db31d516d2a0cb4f)]:
  - @medusajs/framework@2.20.1

## 2.20.0

### Patch Changes

- [#16545](https://github.com/medusajs/medusa/pull/16545) [`4857d15bdcaf5a0648e7adc5b0b40312e23b5c02`](https://github.com/medusajs/medusa/commit/4857d15bdcaf5a0648e7adc5b0b40312e23b5c02) Thanks [@sradevski](https://github.com/sradevski)! - Match admin search prefixes on the last query term so "dtc sta" still finds "Dtc starter".

- [#16545](https://github.com/medusajs/medusa/pull/16545) [`4857d15bdcaf5a0648e7adc5b0b40312e23b5c02`](https://github.com/medusajs/medusa/commit/4857d15bdcaf5a0648e7adc5b0b40312e23b5c02) Thanks [@sradevski](https://github.com/sradevski)! - Remove the in-memory local search provider. Indexes are created only by `db:migrate`, never at application start.

- [#16508](https://github.com/medusajs/medusa/pull/16508) [`c660642e0dcba2a581086b5176ab8fbc06127ed8`](https://github.com/medusajs/medusa/commit/c660642e0dcba2a581086b5176ab8fbc06127ed8) Thanks [@shahednasser](https://github.com/shahednasser)! - fix(search, query, types): return fields and relations not in the search index

- [#16457](https://github.com/medusajs/medusa/pull/16457) [`693310310610cf439fabb73230187028f2755696`](https://github.com/medusajs/medusa/commit/693310310610cf439fabb73230187028f2755696) Thanks [@sradevski](https://github.com/sradevski)! - Implement Medusa Cloud as a built-in search provider

- [#16541](https://github.com/medusajs/medusa/pull/16541) [`c1e5a8f63988698df7f92b8f1e75f63ab8fdee64`](https://github.com/medusajs/medusa/commit/c1e5a8f63988698df7f92b8f1e75f63ab8fdee64) Thanks [@sradevski](https://github.com/sradevski)! - Drop the previous search provider's indexes when `db:migrate` switches engines.

  Log seed/reindex progress (count, rate, last key) so large catalogs can be followed.

- [#16643](https://github.com/medusajs/medusa/pull/16643) [`e01b039f256cb8224dd70a99662a49d0e8cf65d1`](https://github.com/medusajs/medusa/commit/e01b039f256cb8224dd70a99662a49d0e8cf65d1) Thanks [@sradevski](https://github.com/sradevski)! - Add multiple query support in query.search, move searchMany to provider

- Updated dependencies [[`847612908fdd1c11a4df09ccc2e8ab44d338bb04`](https://github.com/medusajs/medusa/commit/847612908fdd1c11a4df09ccc2e8ab44d338bb04), [`785fd2b8a978201638a4d8d5ae9eea483958c0fb`](https://github.com/medusajs/medusa/commit/785fd2b8a978201638a4d8d5ae9eea483958c0fb), [`706ce874672c9cd1d8fc0c5429fc0dd24e6910a9`](https://github.com/medusajs/medusa/commit/706ce874672c9cd1d8fc0c5429fc0dd24e6910a9), [`6a2fce501f3bcd459c21a67f586c7a15b905ff0f`](https://github.com/medusajs/medusa/commit/6a2fce501f3bcd459c21a67f586c7a15b905ff0f), [`5e06e544a296b9033f20f71f11c559f81a0e5739`](https://github.com/medusajs/medusa/commit/5e06e544a296b9033f20f71f11c559f81a0e5739)]:
  - @medusajs/framework@2.20.0

## 2.19.0

### Patch Changes

- [#16298](https://github.com/medusajs/medusa/pull/16298) [`5f4d93c374b0ad0b0a31e75de98c7557e0415677`](https://github.com/medusajs/medusa/commit/5f4d93c374b0ad0b0a31e75de98c7557e0415677) Thanks [@sradevski](https://github.com/sradevski)! - Add the Search Module: provider-backed search with an in-memory (Orama) provider, the `query.search` primitive, index definition discovery from `search/`, index migrations through `db:migrate`, event-driven ingestion, and an `/admin/search` endpoint

- Updated dependencies [[`372a1ab8fa4c8415f1eda294e3c4c5d9dbee4a30`](https://github.com/medusajs/medusa/commit/372a1ab8fa4c8415f1eda294e3c4c5d9dbee4a30), [`5f4d93c374b0ad0b0a31e75de98c7557e0415677`](https://github.com/medusajs/medusa/commit/5f4d93c374b0ad0b0a31e75de98c7557e0415677), [`5105fec20908cf7bcd7f5f859674acdd8a38b982`](https://github.com/medusajs/medusa/commit/5105fec20908cf7bcd7f5f859674acdd8a38b982)]:
  - @medusajs/framework@2.19.0
