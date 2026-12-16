"use client"

import React from "react"
import { createContext, useContext } from "react"

const ActiveIntroSectionContext = createContext<string | undefined>(undefined)

type ActiveIntroSectionProviderProps = {
  slug?: string
  children: React.ReactNode
}

const ActiveIntroSectionProvider = ({
  slug,
  children,
}: ActiveIntroSectionProviderProps) => {
  return (
    <ActiveIntroSectionContext.Provider value={slug}>
      {children}
    </ActiveIntroSectionContext.Provider>
  )
}

export const useActiveIntroSection = () => useContext(ActiveIntroSectionContext)

export default ActiveIntroSectionProvider
