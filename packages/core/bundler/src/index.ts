import path from "path"
export { bundleBackend } from "./bundle-backend"
export { BUNDLE_FILE_NAME, BUNDLE_MARKER } from "./constants"
export type { BundleBackendOptions, Collected } from "./types"
export {
  explainBundle,
  formatExplanation,
  formatSummary,
  readBundleAnalysis,
  summarizeBundle,
} from "./analyze"
export { formatBoot, summarizeBoot } from "./boot"

/** Load it with `node --require` to write a CPU profile to MEDUSA_BUNDLE_BOOT_PROFILE */
export const BOOT_PROFILE_PRELOAD = path.join(
  __dirname,
  "boot-profile-preload.js"
)
