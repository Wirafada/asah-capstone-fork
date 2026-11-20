import 'dotenv/config';
import { createApp } from './app.js';
import { parseEnvironment } from './config/env.js';

const config = parseEnvironment(process.env);
const server = createApp(config).listen(config.PORT, () => {
  console.info(`API listening on http://localhost:${config.PORT}`);
});

server.on('error', (error) => {
  console.error('API failed to start:', error.message);
  process.exitCode = 1;
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`${signal} received; closing the HTTP server.`);
  const timeout = setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10_000);
  timeout.unref();

  server.close((error) => {
    clearTimeout(timeout);
    if (error) {
      console.error('API shutdown failed:', error.message);
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
