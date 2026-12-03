/**
 * Inlined in the bundle's entry: calls a registry entry for a require that
 * reached the loader hook, or tells the hook to load from the disk.
 *
 * A registry entry is `() => require(file)`. For a bundled file the build
 * turned that into the module itself, which also answers while the module is
 * still loading (with what it exported so far), like Node does for a circular
 * require. For a file left external it is still a plain require, which comes
 * straight back to the hook: that one has to load from the disk.
 *
 * Which of the two an entry is only shows when it is called: the require of
 * an external entry arrives while a call made on re-entry is still running.
 * So a require for an entry that is already loading calls it again, and an
 * entry seen a third time is remembered as external.
 */
export const RUNTIME_CALL_ENTRY = `
var __medusaEntryCalls = new Map();
var __medusaExternalEntries = new Set();
function __medusaCallEntry(entry, loadFromDisk) {
  var calls = __medusaEntryCalls.get(entry) || 0;
  if (calls >= 2) {
    __medusaExternalEntries.add(entry);
  }
  if (calls && __medusaExternalEntries.has(entry)) {
    return loadFromDisk();
  }
  __medusaEntryCalls.set(entry, calls + 1);
  try {
    return entry();
  } finally {
    if (calls) {
      __medusaEntryCalls.set(entry, calls);
    } else {
      __medusaEntryCalls.delete(entry);
    }
  }
}
`
