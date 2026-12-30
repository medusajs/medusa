"use client"

import React from "react"
import { useOsShortcut } from "@/hooks/use-os-shortcut"

/**
 * Renders the shortcut key of the reader's OS. Use it in MDX pages, since they're
 * rendered on the server where the OS isn't known.
 */
export const OsShortcut = () => <>{useOsShortcut()}</>
