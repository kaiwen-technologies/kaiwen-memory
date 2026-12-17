import { createVitestConfig } from '@kaiwen-technologies/config/vitest';

export default createVitestConfig({
  test: {
    // The product prototype suites (shell, every route, axe) and the preview suite all transform large lazy chunks
    // (lucide-react, recharts, shiki) on a cold import. Four workers at once starve the first lazy import of the
    // preview suite past its 5 s wait. Two workers keep every wait within its existing limit (no timeout was raised).
    maxWorkers: 2,
  },
});
