import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      thresholds: {
        'server/db.ts': {
          lines: 85,
          branches: 70,
        },
        'server/requestValidation.ts': {
          lines: 95,
          branches: 90,
        },
      },
    },
  },
});
