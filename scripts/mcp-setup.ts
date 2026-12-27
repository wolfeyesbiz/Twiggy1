import fs from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:3000';
const res = await fetch(`${base}/api/eval/token`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 }),
});
const { token } = (await res.json()) as { token: string };
const url = `${base}/mcp`;
fs.mkdirSync('.cursor', { recursive: true });
fs.writeFileSync(
  '.cursor/mcp.json',
  JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
);
console.log('Wrote .cursor/mcp.json. Claude Desktop config:');
console.log(
  JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          command: 'npx',
          args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${AUTH}'],
          env: { AUTH: `Bearer ${token}` },
        },
      },
    },
    null,
    2,
  ),
);
