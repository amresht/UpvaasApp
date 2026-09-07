// auth_module/server.js (Entry point delegating to src/server.js)
import { buildServer, start } from './src/server.js';

export { buildServer, start };

if (process.argv[1]?.endsWith('server.js')) {
  start();
}
