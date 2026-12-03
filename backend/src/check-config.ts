// Run first by start.sh: validates .env and stops the container with a clear message if it is wrong.
import { loadConfig } from './lib/config';

try {
  loadConfig();
  console.log('Configuration OK');
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
