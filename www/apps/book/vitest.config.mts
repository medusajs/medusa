import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import { resolve } from 'path'

export default defineConfig({
  plugins: [
    tsconfigPaths({
      configNames: ["tsconfig.tests.json"]
    }), 
    react()
  ],
  test: {
    environment: 'jsdom',
    exclude: [...configDefaults.exclude, 'agent-docs.test.ts'],
    setupFiles: [resolve(__dirname, '../../vitest.setup.ts')],
  },
})
