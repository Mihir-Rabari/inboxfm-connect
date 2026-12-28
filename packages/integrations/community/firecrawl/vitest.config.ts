import path from 'path'
import { defineConfig } from 'vitest/config'

const repoRoot = path.resolve(__dirname, '../../../..')

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
  },
  resolve: {
    alias: {
      '@inboxfm-connect/pieces-framework': path.resolve(repoRoot, 'packages/integrations/framework/src/index.ts'),
      '@inboxfm-connect/pieces-common': path.resolve(repoRoot, 'packages/integrations/common/src/index.ts'),
      '@inboxfm-connect/core-piece-types': path.resolve(repoRoot, 'packages/core/piece-types/src/index.ts'),
      '@inboxfm-connect/core-utils': path.resolve(repoRoot, 'packages/core/utils/src/index.ts'),
    },
  },
})
