import { createServer } from './createServer';
import { registerSocketHandlers } from './socket';
import { drainSaves, savesEnabled } from './saves';

const { server, io } = createServer();

registerSocketHandlers(io);

const PORT = process.env.PORT || 8080;

server.listen(PORT, () => console.log(`Server is running on ${PORT}`));
console.info(savesEnabled ? 'Neon saves enabled. Connecting on first join.' : 'No DATABASE_URL. Games are in memory only.');

process.once('SIGTERM', async () => {
  const deadline = setTimeout(() => process.exit(1), 20000);
  await io.close();
  await drainSaves();
  clearTimeout(deadline);
  process.exit(0);
});
