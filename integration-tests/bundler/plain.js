// Invoke the same Medusa commands as the launcher, without CLI discovery.
const directory = process.cwd()
const command = {
  start: "start",
  "db:migrate": "db/migrate",
  "db:migrate:scripts": "db/run-scripts",
}[process.argv[2]]

require(`@medusajs/medusa/commands/${command}`).default({
  directory,
  skipScripts: true,
  skipSearch: true,
  executeSafeLinks: true,
  host: "127.0.0.1",
  port: process.env.PORT,
  types: false,
})
