import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // This project sits in a OneDrive folder whose name is stored on disk decomposed
    // ("Ta\u0300i lie\u0323\u0302u") while the shell reports it precomposed ("Tài liệu").
    // Node resolves bare imports ("vitest") to the on-disk spelling but keeps the shell
    // spelling for relative imports, so the default thread/process pools end up with two
    // copies of @vitest/runner and every describe() throws
    // "Cannot read properties of undefined (reading 'config')".
    // The VM pool evaluates the test file and the runner in one module graph, so it works
    // on this path (and on ordinary paths it behaves the same, only slower).
    pool: 'vmThreads',
  },
});
