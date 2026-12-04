/**
 * The flags the bundle's launcher (`medusa-bundle.js`, see `@medusajs/bundler`)
 * supports for each command it runs. Anything else goes through the full CLI.
 * Plain JavaScript, shared by `cli.js` (which must not load TypeScript support
 * before handing over) and the CLI's `start` command.
 */
module.exports = {
  start: [
    "-p",
    "--port",
    "-H",
    "--host",
    "--cluster",
    "--workers",
    "--servers",
  ],
  "db:migrate": [
    "--skip-scripts",
    "--skip-links",
    "--skip-search",
    "--execute-all-links",
    "--execute-safe-links",
    "--execute-all-search",
    "--execute-safe-search",
    "--concurrency",
    "--all-or-nothing",
  ],
  "db:migrate:scripts": [],
  "db:migrate:search": ["--execute-all-search", "--execute-safe-search"],
}
