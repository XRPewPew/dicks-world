import { fileURLToPath } from 'node:url';
import express from 'express';

const port = Number(process.env.PORT) || 3001;
const dist = fileURLToPath(new URL('../dist', import.meta.url));

const app = express();
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use(express.static(dist));

app.listen(port, () => {
  console.log(`Dick's World server listening on http://localhost:${port}`);
});
