import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dataDir = path.join(root, 'data', 'twiggy_genie_v1');
const outputDir = path.join(root, 'public', 'assets', 'menu-images');
const dishDir = path.join(outputDir, 'dishes');
const restaurantDir = path.join(outputDir, 'restaurants');

function parseCsv(text) {
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(value); value = ''; }
    else if (c === '\n') { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (value.length || row.length) { row.push(value.replace(/\r$/, '')); rows.push(row); }
  const [header, ...records] = rows;
  return records.filter(r => r.some(v => v !== '')).map(r =>
    Object.fromEntries(header.map((key, i) => [key, r[i] ?? '']))
  );
}

const palette = [
  ['#FCE7C8', '#D97706', '#7C2D12'], ['#DCFCE7', '#16A34A', '#14532D'],
  ['#FDE2E2', '#DC2626', '#7F1D1D'], ['#E0E7FF', '#6366F1', '#312E81'],
  ['#F3E8FF', '#9333EA', '#581C87'], ['#CFFAFE', '#0891B2', '#164E63'],
  ['#FEF3C7', '#CA8A04', '#713F12'], ['#FFE4E6', '#E11D48', '#881337'],
];
const foodEmoji = [
  ['dosa', '🥞'], ['idli', '🍘'], ['vada', '🍩'], ['rice', '🍚'],
  ['biryani', '🍛'], ['chicken', '🍗'], ['mutton', '🍖'], ['fish', '🐟'],
  ['prawn', '🍤'], ['noodle', '🍜'], ['pasta', '🍝'], ['pizza', '🍕'],
  ['burger', '🍔'], ['sandwich', '🥪'], ['wrap', '🌯'], ['roll', '🌯'],
  ['salad', '🥗'], ['soup', '🍲'], ['paneer', '🧀'], ['chaat', '🥙'],
  ['puri', '🥙'], ['pav', '🥖'], ['cake', '🍰'], ['ice cream', '🍨'],
  ['kulfi', '🍦'], ['jamun', '🍮'], ['rasmalai', '🍮'], ['sweet', '🍬'],
  ['tea', '🫖'], ['coffee', '☕'],
];
const escapeXml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function makeSvg(title, subtitle, id, restaurant = false) {
  const hash = createHash('sha256').update(id + title).digest('hex');
  const [bg, accent, ink] = palette[parseInt(hash.slice(0, 2), 16) % palette.length];
  const rotation = parseInt(hash.slice(2, 4), 16) % 17 - 8;
  const lower = title.toLowerCase();
  const emoji = restaurant ? '🏪' : (foodEmoji.find(([key]) => lower.includes(key))?.[1] ?? '🍽️');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
<defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${bg}"/><stop offset="1" stop-color="#fffaf2"/></linearGradient><filter id="s"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-opacity=".16"/></filter></defs>
<rect width="640" height="480" rx="34" fill="url(#bg)"/>
<circle cx="520" cy="85" r="95" fill="${accent}" opacity=".10"/><circle cx="95" cy="390" r="120" fill="${accent}" opacity=".08"/>
<g filter="url(#s)"><ellipse cx="320" cy="226" rx="180" ry="145" fill="#fff" stroke="#eadfce" stroke-width="9"/><ellipse cx="320" cy="226" rx="147" ry="114" fill="${bg}" stroke="${accent}" stroke-width="5"/>
<g transform="rotate(${rotation} 320 226)"><text x="320" y="270" text-anchor="middle" font-size="142" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">${emoji}</text></g></g>
<rect x="34" y="365" width="572" height="82" rx="20" fill="#ffffff" opacity=".88"/>
<text x="320" y="399" text-anchor="middle" font-family="Arial,sans-serif" font-size="23" font-weight="700" fill="${ink}">${escapeXml(title.slice(0, 36))}</text>
<text x="320" y="426" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" fill="#66584a">${escapeXml(subtitle.slice(0, 55))} · ${escapeXml(id)}</text>
</svg>`;
}

await mkdir(dishDir, { recursive: true });
await mkdir(restaurantDir, { recursive: true });
const dishes = parseCsv(await readFile(path.join(dataDir, 'dishes.csv'), 'utf8').then(s => s.replace(/^\uFEFF/, '')));
const restaurants = parseCsv(await readFile(path.join(dataDir, 'restaurants.csv'), 'utf8').then(s => s.replace(/^\uFEFF/, '')));
const manifest = { dishes: {}, restaurants: {} };

for (const dish of dishes) {
  const file = path.join(dishDir, `${dish.id}.svg`);
  await writeFile(file, makeSvg(dish.name, `${dish.veg_type.toUpperCase()} · Twiggy menu`, dish.id), 'utf8');
  manifest.dishes[dish.id] = `/assets/menu-images/dishes/${dish.id}.svg`;
}
for (const restaurant of restaurants) {
  const file = path.join(restaurantDir, `${restaurant.id}.svg`);
  await writeFile(file, makeSvg(restaurant.name, `${restaurant.cuisine} · ${restaurant.city}`, restaurant.id, true), 'utf8');
  manifest.restaurants[restaurant.id] = `/assets/menu-images/restaurants/${restaurant.id}.svg`;
}
await writeFile(path.join(outputDir, 'image-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
await writeFile(path.join(outputDir, 'README.txt'),
  `Twiggy per-record image assets\n\nGenerated ${dishes.length} dish SVG thumbnails and ${restaurants.length} restaurant SVG thumbnails from the CSV datasets.\nDish files are keyed by dish ID; restaurant files are keyed by restaurant ID.\nimage-manifest.json maps every record ID to its public asset path.\n\nThese are lightweight illustrated thumbnails, not photographic food images.\n`, 'utf8');
console.log(`Generated ${dishes.length} dish images and ${restaurants.length} restaurant images.`);
