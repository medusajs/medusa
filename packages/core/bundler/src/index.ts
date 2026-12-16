import path from "path"
export { bundleBackend } from "./bundle-backend"
export { BUNDLE_FILE_NAME, BUNDLE_MARKER } from "./constants"
export type { BundleBackendOptions, Collected } from "./types"
export {
  explainBundle,
  formatExplanation,
  formatSummary,
  packageOfKey,
  readBundleAnalysis,
  summarizeBundle,
} from "./analyze"
export type { BundleExplanation, BundleSummary } from "./analyze"
export type { BundleAnalysis } from "./analysis"
export { ANALYSIS_FILE_NAME } from "./constants"
export { formatBoot, summarizeBoot } from "./boot"
export type { BootSummary, CpuProfile } from "./boot"

/** Load it with `node --require` to write a CPU profile to MEDUSA_BUNDLE_BOOT_PROFILE */
export const BOOT_PROFILE_PRELOAD = path.join(
  __dirname,
  "boot-profile-preload.js"
)
