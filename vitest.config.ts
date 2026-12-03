import { defineConfig } from 'vitest/config';
// CPU-bound simulation tests saturate every core; leave headroom so the main process answers worker RPCs in time.
export default defineConfig({ test: { projects: ['packages/*'], maxWorkers: 12 } });
