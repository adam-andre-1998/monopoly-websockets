import { createServer } from './createServer';
import { registerSocketHandlers } from './socket';
import { drainSaves, savesEnabled } from './saves';

const { server, io } = createServer();

registerSocketHandlers(io);

const PORT = process.env.PORT || 8080;

server.listen(PORT, () => console.log(`Server is running on ${PORT}`));
console.info(savesEnabled ? 'Postgres saves and leaderboard enabled.' : 'No DATABASE_URL. Games are in memory only.');

async function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 20000);
  await io.close();
  await drainSaves();
  clearTimeout(deadline);
  process.exit(0);
}

process.once('SIGTERM', () => { void shutdown(); });
