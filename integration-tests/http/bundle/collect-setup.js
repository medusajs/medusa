// The feature-flag fixture creates a job spy at import time.
globalThis.jest = require("jest-mock")
require("@medusajs/test-utils/dist/license").setTestLicense([
  "rbac",
  "auth-oidc",
  "audit",
])
