import { parseMegaLink, resolveLink } from '/tmp/opencode/realink/resolve.js';
const link = 'https://mega.nz/folder/3owhWAII#T4PiUatYC4I2-oGNx17pBw';
const parsed = parseMegaLink(link);
const res = await resolveLink(parsed);
const handles = res.files.slice(0, 50).map((f) => f.handle);
const proxy = 'https://compile-ethernet-helpful-southeast.trycloudflare.com/proxy?url=' + encodeURIComponent('https://megahelper.liquidx.eu.org/api/urls');
const r = await fetch(proxy, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ folder: parsed.handle, handles }),
});
const text = await r.text();
console.log('status:', r.status);
console.log('body:', text.slice(0, 500));
