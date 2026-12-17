# Bundled deployment smoke test

From a built workspace, run as a non-root user with Node 22.22+ and
PostgreSQL's `initdb` and `pg_ctl` on `PATH`:

```sh
node --test integration-tests/bundler/deployment.test.js
```

The test moves `.medusa/server` outside the checkout, removes the build
project and restricts file access to the deployment directory. It runs
migrations and starts the production launcher against a temporary database.
A plugin route renders a stylesheet from a migrated setting, a plugin
asset and a native CSS compiler.
