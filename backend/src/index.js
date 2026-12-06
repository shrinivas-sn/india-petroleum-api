import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { remoteFromEnv, statsRemoteFromEnv } from './data-store.js';

// DATA_REMOTE=off keeps the API on the data bundled with it (local runs, tests).
// Failed refreshes go to the server log (Vercel keeps it); the tests leave the store silent.
const remote = remoteFromEnv();
const statsRemote = statsRemoteFromEnv();
const log = (line) => console.error(line);
const { app } = createApp({
  remote: remote && { ...remote, log },
  statsRemote: statsRemote && { ...statsRemote, log },
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`India Petroleum API listening on port ${port}`);
  });
}

export default app;
