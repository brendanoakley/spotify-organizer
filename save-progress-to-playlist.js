/**
 * save-progress-to-playlist.js
 * Creates a new Spotify playlist and adds all track IDs from import-progress.json
 *
 * Usage: node save-progress-to-playlist.js
 */

const https = require('https');
const fs = require('fs');

const SERVER_URL = 'http://127.0.0.1:8888';
const PROGRESS_FILE = require('path').join(__dirname, 'import-progress.json');
const PLAYLIST_NAME = 'Liked Songs Import';
const EXISTING_PLAYLIST_ID = null; // Set this to your playlist ID to add to existing, e.g. '2hKV1rI57M9wanplpSXL9z'

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : require('http');
    lib.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch(e) { reject(e); } });
    }).on('error', reject);
  });
}

function spotifyRequest(method, path, token, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = body ? JSON.stringify(body) : null;
    const req = https.request({
      hostname: 'api.spotify.com',
      path, method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(bodyStr ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {})
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 400) reject(new Error(`${res.statusCode}: ${data.slice(0, 200)}`));
        else { try { resolve(data ? JSON.parse(data) : {}); } catch(e) { resolve({}); } }
      });
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function main() {
  const { token } = await httpGet(`${SERVER_URL}/api/token`);
  if (!token) { console.error('Not authenticated — start server.js and log in'); process.exit(1); }

  const progress = JSON.parse(fs.readFileSync(PROGRESS_FILE));
  const trackIds = progress.trackIds;
  console.log(`Found ${trackIds.length} track IDs in progress file.`);

  // Get user ID
  const me = await spotifyRequest('GET', '/v1/me', token);
  console.log(`Logged in as: ${me.display_name}`);

  // Use existing playlist or create a new one
  let playlist;
  if (EXISTING_PLAYLIST_ID) {
    playlist = await spotifyRequest('GET', `/v1/playlists/${EXISTING_PLAYLIST_ID}`, token);
    console.log(`Using existing playlist: ${playlist.name} (${playlist.id})`);
  } else {
    playlist = await spotifyRequest('POST', `/v1/me/playlists`, token, {
      name: PLAYLIST_NAME,
      description: `Imported from liked-songs.txt — ${trackIds.length} tracks`,
      public: false
    });
    console.log(`Created playlist: ${playlist.name} (${playlist.id})`);
    console.log(`\nTo add more songs tomorrow, set EXISTING_PLAYLIST_ID = '${playlist.id}' in the script.`);
  }

  // Add tracks in batches of 100
  const uris = trackIds.map(id => `spotify:track:${id}`);
  let added = 0;
  for (let i = 0; i < uris.length; i += 100) {
    const batch = uris.slice(i, i + 100);
    await spotifyRequest('POST', `/v1/playlists/${playlist.id}/items`, token, { uris: batch });
    added += batch.length;
    console.log(`Added ${added}/${uris.length} tracks...`);
  }

  console.log(`\nDone! Playlist "${PLAYLIST_NAME}" created with ${added} songs.`);
  console.log(`Open in Spotify: ${playlist.external_urls.spotify}`);
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
