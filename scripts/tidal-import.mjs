// Builds data/friend.json from a TIDAL account: liked tracks + playlists, one song per album.
// Needs Node 18+. Usage: node scripts/tidal-import.mjs YOUR_CLIENT_ID [--saved-playlists]
// Register http://localhost:8888/callback as redirect URI on developer.tidal.com.
// The login happens on TIDAL's own page; no password or token is written to disk.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

const CLIENT_ID = process.argv[2];
const SAVED = process.argv.includes('--saved-playlists');
if (!CLIENT_ID) { console.error('Usage: node scripts/tidal-import.mjs CLIENT_ID [--saved-playlists]'); process.exit(1); }
const API = 'https://openapi.tidal.com/v2';
const REDIRECT = 'http://localhost:8888/callback';
const OUT = new URL('../data/friend.json', import.meta.url);
const REPORT = new URL('./import-report.txt', import.meta.url);
const CACHE = new URL('./.import-cache.json', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Drops edition suffixes such as "(2011 Remaster)" or "[Deluxe Edition]".
const clean = (s) => String(s || '').replace(/\s*[([][^)\]]*(remaster|deluxe|edition|anniversary|expanded|version)[^)\]]*[)\]]/gi, '').replace(/\s+-\s+[^-]*(remaster|edition)[^-]*$/i, '').trim();

async function login() {
  const verifier = crypto.randomBytes(48).toString('base64url');
  const state = crypto.randomBytes(12).toString('hex');
  const url = 'https://login.tidal.com/authorize?' + new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, state,
    scope: 'user.read collection.read playlists.read',
    code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
  });
  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, REDIRECT);
      if (u.pathname !== '/callback' || u.searchParams.get('state') !== state) { res.writeHead(404); res.end(); return; }
      res.end('Done. You can close this tab.');
      server.close();
      const c = u.searchParams.get('code');
      c ? resolve(c) : reject(new Error('Login refused'));
    });
    server.listen(8888, () => console.log('\nOpen this address and log in with the TIDAL account:\n\n' + url + '\n'));
  });
  const res = await fetch('https://auth.tidal.com/v1/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: CLIENT_ID, code, redirect_uri: REDIRECT, code_verifier: verifier }),
  });
  if (!res.ok) throw new Error(`TIDAL login failed: ${res.status} ${await res.text()}`);
  return res.json();
}

let tokens;
async function tidal(path, attempt = 0) {
  const res = await fetch(path.startsWith('http') ? path : API + path, { headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/vnd.api+json' } });
  if (res.status === 401 && attempt < 1 && tokens.refresh_token) {
    const r = await fetch('https://auth.tidal.com/v1/oauth2/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: tokens.refresh_token }) });
    if (r.ok) tokens = { ...tokens, ...(await r.json()) };
    return tidal(path, attempt + 1);
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    await sleep((Number(res.headers.get('retry-after')) || 3 * (attempt + 1)) * 1000);
    return tidal(path, attempt + 1);
  }
  if (!res.ok) throw new Error(`TIDAL ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}
async function pages(path) {
  const all = [];
  while (path) {
    const d = await tidal(path);
    all.push(...(d.data || []));
    const next = d.links?.next;
    path = next ? (next.startsWith('http') ? next : API + next) : null;
    await sleep(250);
  }
  return all;
}

async function collect() {
  const me = await tidal('/users/me');
  const country = me.data?.attributes?.country || 'FR';
  const found = new Map();
  const add = (items, liked) => {
    for (const id of new Set(items.filter((i) => i.type === 'tracks').map((i) => i.id))) {
      const t = found.get(id) || { id, liked: false, playlists: 0 };
      if (liked) t.liked = true; else t.playlists++;
      found.set(id, t);
    }
  };
  add(await pages(`/userCollectionTracks/me/relationships/items?countryCode=${country}`), true);
  console.log(`Liked tracks: ${found.size}`);
  const ids = new Set((await pages(`/playlists?filter%5Bowners.id%5D=me&countryCode=${country}`)).map((p) => p.id));
  if (SAVED) (await pages(`/userCollectionPlaylists/me/relationships/items?countryCode=${country}`)).forEach((p) => ids.add(p.id));
  for (const id of ids) {
    try { add(await pages(`/playlists/${id}/relationships/items?countryCode=${country}`), false); }
    catch (e) { console.warn(`Playlist skipped: ${e.message}`); }
  }
  console.log(`Playlists: ${ids.size}, unique tracks: ${found.size}`);

  const tracks = [];
  const all = [...found.keys()];
  for (let i = 0; i < all.length; i += 20) {
    const q = new URLSearchParams({ countryCode: country, include: 'artists,albums' });
    all.slice(i, i + 20).forEach((id) => q.append('filter[id]', id));
    const d = await tidal(`/tracks?${q}`);
    const inc = new Map((d.included || []).map((x) => [`${x.type}:${x.id}`, x.attributes || {}]));
    for (const t of d.data || []) {
      const artist = inc.get(`artists:${t.relationships?.artists?.data?.[0]?.id}`)?.name;
      const album = inc.get(`albums:${t.relationships?.albums?.data?.[0]?.id}`) || {};
      const title = t.attributes?.title;
      if (!artist || !title) continue;
      tracks.push({ ...found.get(t.id), title, artist, album: album.title || title, albumType: String(album.albumType || album.type || '').toLowerCase(), tidalYear: Number(String(album.releaseDate || '').slice(0, 4)) || undefined });
    }
    await sleep(300);
  }
  return tracks;
}

// One per album: liked first, then the track found in the most playlists.
function onePerAlbum(tracks) {
  const best = new Map();
  [...tracks].sort((a, b) => Number(b.liked) - Number(a.liked) || b.playlists - a.playlists).forEach((t) => {
    const key = `${norm(t.artist)}|${norm(clean(t.album))}`;
    if (!best.has(key)) best.set(key, t);
  });
  return [...best.values()];
}

// Earliest release known to MusicBrainz (1 request per second).
async function originalYear(t) {
  const compilation = t.albumType === 'compilation';
  const entity = compilation ? 'recording' : 'release-group';
  const q = `${entity === 'recording' ? 'recording' : 'releasegroup'}:"${clean(compilation ? t.title : t.album).replace(/["\\]/g, ' ')}" AND artist:"${t.artist.replace(/["\\]/g, ' ')}"`;
  await sleep(1100);
  const res = await fetch(`https://musicbrainz.org/ws/2/${entity}?${new URLSearchParams({ query: q, fmt: 'json', limit: '10' })}`, { headers: { 'User-Agent': 'SaveOneUltimate/1.0 (https://github.com/Kiroonrust/SaveOneUltimate)' } });
  if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
  const d = await res.json();
  const years = (d[`${entity}s`] || []).filter((x) => x.score >= 90).map((x) => Number(String(x['first-release-date'] || '').slice(0, 4))).filter(Boolean);
  return years.length ? Math.min(...years) : null;
}

// iTunes preview and cover (about 20 requests per minute allowed).
async function itunes(t) {
  await sleep(3100);
  const res = await fetch(`https://itunes.apple.com/search?${new URLSearchParams({ term: `${t.artist} ${clean(t.title)}`, media: 'music', entity: 'song', limit: '10', country: 'US' })}`);
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  const want = norm(clean(t.title));
  const who = norm(t.artist);
  const hits = ((await res.json()).results || []).filter((r) => r.previewUrl && norm(r.artistName).includes(who) && norm(clean(r.trackName)) === want);
  const hit = hits.find((r) => norm(clean(r.collectionName)) === norm(clean(t.album))) || hits[0];
  return hit ? { previewUrl: hit.previewUrl, cover: (hit.artworkUrl100 || '').replace('100x100bb', '600x600bb'), albumId: hit.collectionId } : { noPreview: true };
}

tokens = await login();
const picked = onePerAlbum(await collect());
if (!picked.length) throw new Error('No tracks found; friend.json was not written.');
console.log(`Albums: ${picked.length}. Looking up years and previews, about ${Math.ceil(picked.length * 4.5 / 60)} minutes.`);
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { /* first run */ }
const songs = [];
const report = [];
for (const [i, t] of picked.entries()) {
  let c = cache[t.id];
  if (!c) {
    c = {};
    let ok = true;
    try { c.year = await originalYear(t); } catch (e) { ok = false; report.push(`${t.artist} - ${t.title}: ${e.message}`); }
    try { Object.assign(c, await itunes(t)); } catch (e) { ok = false; c.noPreview = true; report.push(`${t.artist} - ${t.title}: ${e.message}`); }
    // Failed lookups are not cached, so running the script again retries them.
    if (ok) { cache[t.id] = c; fs.writeFileSync(CACHE, JSON.stringify(cache)); }
  }
  const { year, ...media } = c;
  if (!year) report.push(`${t.artist} - ${t.album}: year not confirmed, using TIDAL's ${t.tidalYear || 'none'}`);
  if (media.noPreview) report.push(`${t.artist} - ${t.title}: no preview (YouTube link)`);
  songs.push({ id: `tidal-${t.id}`, title: t.title, artist: t.artist, album: clean(t.album), year: year || t.tidalYear, ...media });
  if ((i + 1) % 10 === 0) console.log(`${i + 1}/${picked.length}`);
}
songs.sort((a, b) => (Number(a.year) || Number.MAX_SAFE_INTEGER) - (Number(b.year) || Number.MAX_SAFE_INTEGER) || String(a.artist || '').localeCompare(String(b.artist || ''), undefined, { sensitivity: 'base' }) || String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
fs.writeFileSync(OUT, JSON.stringify({ songs }, null, 2));
fs.writeFileSync(REPORT, report.join('\n'));
console.log(`Wrote ${songs.length} songs to data/friend.json. Check scripts/import-report.txt.`);
