// vue-tsc on TypeScript 6: TypeScript 7, the project's `typescript`, has no compiler API
// for vue-tsc to run on (#532). Takes vue-tsc's arguments.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

require('vue-tsc').run(require.resolve('@typescript/typescript6/lib/tsc'));
