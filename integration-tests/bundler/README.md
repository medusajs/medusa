# Bundled deployment integration test

Run from the root of a built workspace with Node 22.22+ and PostgreSQL's
`initdb` and `pg_ctl` on `PATH`, as a non-root user:

```sh
node --test integration-tests/bundler/parity.test.js
```

The test runs the app normally, builds it with the manifest collector and
bundler, then moves `.medusa/server` outside the checkout and removes the
build project. Both servers use disposable databases. The test compares
schemas and exercises migrations, checkout hooks, plugins, file access,
jobs, event delivery and shutdown over the application lifecycle.

Use `BUNDLER_REDIS=1` with `redis-server` to exercise delivery between a
server and a separate worker. Use `FIXTURE_PROFILE=minimal` separately
to check startup without the optional V8 cache.

Three TODOs track lazy initialization and synchronous service return types
in shared and server mode. Set `STRICT_PARITY=1` to fail on them too.
