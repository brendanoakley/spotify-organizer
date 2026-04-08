#!/usr/bin/env node
// Creates the "70s/80s/90s" playlist from liked-songs.txt
// Run: node create-70s-playlist.js
// Uses client credentials for searching (separate rate limit pool)
// Uses user token (from server) only for playlist creation
// Progress is saved so you can restart safely.

const https = require('https');
const fs = require('fs');
const path = require('path');

// ── Config ──────────────────────────────────────────────────────────────────
const PROGRESS_FILE = '/tmp/seventies_progress.json';
const SONGS_FILE = path.join(__dirname, 'liked-songs.txt');
const DELAY_MS = 350; // 350ms between searches
const CLIENT_ID = '92940d8b6bba4d139418c5a73b54f7ef';
const CLIENT_SECRET = 'd8a416d800e04c3894656963b882f0b1';

// ── Get client credentials token (for search only) ──────────────────────────
function getClientToken() {
  return new Promise((resolve, reject) => {
    const auth = Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64');
    const body = 'grant_type=client_credentials';
    const req = https.request({
      hostname: 'accounts.spotify.com',
      path: '/api/token',
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + auth,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try {
          const data = JSON.parse(d);
          if (data.access_token) resolve(data.access_token);
          else reject(new Error('No client token: ' + d));
        } catch(e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ── Get user token from running server ──────────────────────────────────────
function getUserToken() {
  return new Promise((resolve, reject) => {
    const req = require('http').get('http://127.0.0.1:8888/api/token', (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          const t = JSON.parse(data).token;
          if (!t) reject(new Error('No token - log in at http://127.0.0.1:8888 first'));
          else resolve(t);
        } catch(e) { reject(new Error('Server not running? Start with: node server.js')); }
      });
    });
    req.on('error', () => reject(new Error('Server not running. Start with: node server.js, then log in.')));
  });
}

// ── Spotify API helpers ─────────────────────────────────────────────────────
function spotifyRequest(token, method, apiPath, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'api.spotify.com',
      path: apiPath,
      method,
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' }
    };
    if (bodyStr) opts.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    const req = https.request(opts, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        if (res.statusCode === 429) {
          const wait = Math.min(parseInt(res.headers['retry-after'] || '5'), 30);
          console.log(`⏳ Rate limited. Waiting ${wait}s...`);
          setTimeout(() => spotifyRequest(token, method, apiPath, body).then(resolve).catch(reject), wait * 1000);
          return;
        }
        if (res.statusCode === 401) { reject(new Error('TOKEN_EXPIRED')); return; }
        if (res.statusCode >= 400) { reject(new Error(`${res.statusCode}: ${data}`)); return; }
        try { resolve(data ? JSON.parse(data) : {}); } catch(e) { resolve({}); }
      });
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function searchTrack(clientToken, title, artist) {
  const cleanTitle = title.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s*\[.*?\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanArtist = artist.replace(/\s*feat\..*$/i, '').replace(/\s*&.*$/i, '').trim();

  // Try structured search first
  const q1 = encodeURIComponent('track:' + cleanTitle + ' artist:' + cleanArtist);
  const d1 = await spotifyRequest(clientToken, 'GET', '/v1/search?q=' + q1 + '&type=track&limit=5');
  if (d1.tracks && d1.tracks.items && d1.tracks.items.length > 0) {
    return d1.tracks.items[0].uri;
  }

  // Fallback: simple search
  const q2 = encodeURIComponent(cleanTitle + ' ' + cleanArtist);
  const d2 = await spotifyRequest(clientToken, 'GET', '/v1/search?q=' + q2 + '&type=track&limit=5');
  if (d2.tracks && d2.tracks.items && d2.tracks.items.length > 0) {
    return d2.tracks.items[0].uri;
  }

  return null;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Progress management ─────────────────────────────────────────────────────
function loadProgress() {
  try {
    return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'));
  } catch(e) {
    return { uris: [], skipped: [], searchedIndex: 0, playlistId: null };
  }
}

function saveProgress(progress) {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
}

// ── Main ────────────────────────────────────────────────────────────────────
async function main() {
  console.log('🎵 70s/80s/90s Playlist Creator');
  console.log('================================\n');

  // Get client credentials token for searching
  let clientToken;
  try {
    clientToken = await getClientToken();
    console.log('✓ Got client credentials token (for search)\n');
  } catch(e) {
    console.error('✗ Failed to get client token: ' + e.message);
    process.exit(1);
  }

  // Parse songs file
  const lines = fs.readFileSync(SONGS_FILE, 'utf8').trim().split('\n');
  const songs = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const lastDash = trimmed.lastIndexOf(' - ');
    if (lastDash === -1) continue;
    songs.push({
      title: trimmed.substring(0, lastDash).trim(),
      artist: trimmed.substring(lastDash + 3).trim(),
      line: trimmed
    });
  }
  console.log(`Total songs to find: ${songs.length}\n`);

  // Load progress
  const progress = loadProgress();
  if (progress.searchedIndex > 0) {
    console.log(`Resuming from index ${progress.searchedIndex} (${progress.uris.length} found, ${progress.skipped.length} skipped)\n`);
  }

  // Search remaining songs using client token
  for (let i = progress.searchedIndex; i < songs.length; i++) {
    const { title, artist, line } = songs[i];
    try {
      const uri = await searchTrack(clientToken, title, artist);
      if (uri) {
        progress.uris.push(uri);
      } else {
        progress.skipped.push(line);
      }
    } catch(e) {
      if (e.message === 'TOKEN_EXPIRED') {
        console.log('\n⚠️  Client token expired. Refreshing...');
        try {
          clientToken = await getClientToken();
          console.log('✓ Got new client token. Continuing...\n');
          i--; // retry this song
          continue;
        } catch(e2) {
          console.error('✗ Could not refresh client token.');
          progress.searchedIndex = i;
          saveProgress(progress);
          process.exit(1);
        }
      }
      progress.skipped.push(line);
    }

    progress.searchedIndex = i + 1;

    if ((i + 1) % 50 === 0) {
      saveProgress(progress);
      console.log(`  [${i + 1}/${songs.length}] ${progress.uris.length} found, ${progress.skipped.length} skipped`);
    }

    await sleep(DELAY_MS);
  }

  saveProgress(progress);

  // Deduplicate
  const uniqueUris = [...new Set(progress.uris)];
  console.log(`\n✓ Search complete: ${uniqueUris.length} tracks found, ${progress.skipped.length} skipped\n`);

  // Now get user token for playlist creation
  let userToken;
  try {
    userToken = await getUserToken();
    console.log('✓ Got user token (for playlist creation)\n');
  } catch(e) {
    console.error('✗ ' + e.message);
    console.log('Progress is saved. Start the server, log in, and re-run this script.');
    process.exit(1);
  }

  // Create playlist
  if (!progress.playlistId) {
    console.log('Creating playlist: 70s/80s/90s...');
    const pl = await spotifyRequest(userToken, 'POST', '/v1/me/playlists', {
      name: '70s/80s/90s',
      description: `Classic hits · ${uniqueUris.length} tracks`,
      public: true
    });
    progress.playlistId = pl.id;
    saveProgress(progress);
    console.log('✓ Created playlist: ' + pl.id);
  }

  // Add tracks in batches of 100
  console.log('Adding tracks...');
  for (let i = 0; i < uniqueUris.length; i += 100) {
    const batch = uniqueUris.slice(i, i + 100);
    await spotifyRequest(userToken, 'POST', '/v1/playlists/' + progress.playlistId + '/items', { uris: batch });
    console.log(`  Added ${Math.min(i + 100, uniqueUris.length)}/${uniqueUris.length}`);
  }

  console.log(`\n🎉 Done! "70s/80s/90s" playlist created with ${uniqueUris.length} tracks.`);
  if (progress.skipped.length > 0) {
    console.log(`\nSkipped ${progress.skipped.length} songs (not found on Spotify):`);
    progress.skipped.forEach(s => console.log('  - ' + s));
  }

  // Clean up
  try { fs.unlinkSync(PROGRESS_FILE); } catch(e) {}
}

main().catch(e => console.error('ERROR:', e));
