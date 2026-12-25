import { createApp } from './app.js';

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '127.0.0.1';

const { server } = createApp({ seed: process.env.DINEPULSE_SEED_DEMO === '1' });

server.listen(PORT, HOST, () => {
  console.log(`DinePulse Smart Restaurant Platform running at http://${HOST}:${PORT}`);
});
