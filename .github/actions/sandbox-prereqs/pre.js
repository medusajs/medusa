const { execSync } = require("child_process")

for (const command of [
  "sudo apt-get update -qq",
  "sudo apt-get install -y -qq bubblewrap socat",
  "sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0",
]) {
  execSync(command, { stdio: "inherit" })
}
