# Bundled deployment smoke test

From a built workspace with Node 22.22+ and local PostgreSQL, run:

```sh
DB_USERNAME=postgres DB_PASSWORD=postgres node --test integration-tests/bundler/deployment.test.js
```

The user must be able to create databases. Set `DB_PORT` if PostgreSQL
isn't on port 5432. CI runs this once on the first legacy HTTP shard.

The test moves `.medusa/server` outside the checkout, removes the build
project and restricts file access to the deployment directory. It runs
migrations and starts the production launcher against a temporary database.
A plugin route renders a stylesheet from a migrated setting, a plugin
asset and a native CSS compiler.
