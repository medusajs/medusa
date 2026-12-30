"use client"

import { useSyncExternalStore } from "react"
import { getOsShortcut } from "@/utils/os-browser-utils"

const subscribe = () => () => {}

/**
 * Returns the shortcut key of the user's OS. It's `⌘` on the server and during
 * hydration, since the OS is only known in the browser.
 */
export const useOsShortcut = () =>
  useSyncExternalStore(subscribe, getOsShortcut, () => "⌘")
