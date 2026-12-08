// The cold-paste corpus check (README.md here): its own vitest run, apart from `npm test`
import { fileURLToPath } from 'url';
import base from '../../vite.config.ts';
export default { ...base, root: fileURLToPath(new URL('../..', import.meta.url)), test: { globals: true, include: ['scripts/corpus/**/*.test.ts'], testTimeout: 600000 } };
