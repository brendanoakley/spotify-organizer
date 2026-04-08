/**
 * import-liked-songs.js
 *
 * Reads liked-songs.txt (one "Title - Artist" per line), searches Spotify
 * for each track, then saves them all to your Liked Songs.
 *
 * Saves progress to import-progress.json so it can resume if interrupted.
 *
 * Usage:
 *   1. Start server.js and authenticate via http://127.0.0.1:8888
 *   2. node import-liked-songs.js
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const SERVER_URL = 'http://127.0.0.1:8888';
const SONGS_FILE = path.join(__dirname, 'liked-songs.txt');
const PROGRESS_FILE = path.join(__dirname, 'import-progress.json');
const DELAY_MS = 4000; // 4 seconds between searches — avoids 24hr rate limit ban
const SAVE_BATCH_SIZE = 50;

// ── Helpers ────────────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : require('http');
    lib.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { reject(new Error(`Bad JSON from ${url}: ${data.slice(0, 200)}`)); }
      });
    }).on('error', reject);
  });
}

function spotifyPut(token, endpoint, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const req = https.request({
      hostname: 'api.spotify.com',
      path: endpoint,
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr)
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 429) {
          const retryAfter = parseInt(res.headers['retry-after'] || '5', 10);
          reject(Object.assign(new Error('Rate limited'), { retryAfter }));
        } else if (res.statusCode >= 400) {
          reject(new Error(`Spotify ${res.statusCode} on ${endpoint}: ${data.slice(0, 200)}`));
        } else {
          resolve(res.statusCode);
        }
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

function spotifySearch(token, query) {
  return new Promise((resolve, reject) => {
    const endpoint = `/v1/search?q=${encodeURIComponent(query)}&type=track&limit=1`;
    const req = https.request({
      hostname: 'api.spotify.com',
      path: endpoint,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 429) {
          const retryAfter = parseInt(res.headers['retry-after'] || '5', 10);
          reject(Object.assign(new Error('Rate limited'), { retryAfter }));
        } else if (res.statusCode >= 400) {
          reject(new Error(`Spotify ${res.statusCode}: ${data.slice(0, 200)}`));
        } else {
          try { resolve(JSON.parse(data)); }
          catch(e) { reject(e); }
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function loadProgress() {
  if (fs.existsSync(PROGRESS_FILE)) {
    try { return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')); }
    catch(e) {}
  }
  return { nextIndex: 0, trackIds: [], notFound: [] };
}

function saveProgress(progress) {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  // 1. Get access token from running server
  let token;
  try {
    const { token: t } = await httpGet(`${SERVER_URL}/api/token`);
    if (!t) throw new Error('No token');
    token = t;
  } catch(e) {
    console.error('Could not get token from server. Make sure server.js is running and you are authenticated.');
    console.error('  → Run: node server.js');
    console.error('  → Visit: http://127.0.0.1:8888 and click Login');
    process.exit(1);
  }
  console.log('Got access token from server.\n');

  // 2. Parse liked-songs.txt
  const lines = fs.readFileSync(SONGS_FILE, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  console.log(`Found ${lines.length} songs in liked-songs.txt`);

  // 3. Load progress (resume if interrupted)
  const progress = loadProgress();
  if (progress.nextIndex > 0) {
    console.log(`Resuming from song ${progress.nextIndex + 1} (${progress.trackIds.length} already found)\n`);
  } else {
    console.log('Starting fresh.\n');
  }

  // 4. Search for each song (skipping already done ones)
  for (let i = progress.nextIndex; i < lines.length; i++) {
    const line = lines[i];
    const dashIdx = line.lastIndexOf(' - ');
    let query;
    if (dashIdx !== -1) {
      let title = line.slice(0, dashIdx).trim();
      let artist = line.slice(dashIdx + 3).trim();
      // Strip tags that break Spotify search: [Explicit], [Clean], [feat. X], [Live At...], etc.
      title = title.replace(/\[.*?\]/g, '').trim();
      artist = artist.replace(/\[.*?\]/g, '').trim();
      // Strip "feat." collaborators from artist
      artist = artist.replace(/\s*(feat\.|ft\.|with\s+\w+.*|&.*)/i, '').trim();
      query = `track:${title} artist:${artist}`;
    } else {
      query = line.replace(/\[.*?\]/g, '').trim();
    }

    let result = null;
    let attempts = 0;
    while (attempts < 3) {
      try {
        result = await spotifySearch(token, query);
        break;
      } catch(e) {
        if (e.retryAfter) {
          console.warn(`  Rate limited — waiting ${e.retryAfter}s...`);
          await sleep(e.retryAfter * 1000);
          attempts++;
        } else {
          console.warn(`  Search error for "${line}": ${e.message}`);
          break;
        }
      }
    }

    const trackId = result?.tracks?.items?.[0]?.id;
    if (trackId) {
      progress.trackIds.push(trackId);
      const found = result.tracks.items[0];
      console.log(`[${i + 1}/${lines.length}] ✓ ${found.name} — ${found.artists[0].name}`);
    } else {
      progress.notFound.push(line);
      console.log(`[${i + 1}/${lines.length}] ✗ Not found: ${line}`);
    }

    // Save progress after every song
    progress.nextIndex = i + 1;
    saveProgress(progress);

    if (i < lines.length - 1) await sleep(DELAY_MS);
  }

  console.log(`\nSearch complete. Found: ${progress.trackIds.length}, Not found: ${progress.notFound.length}`);

  if (progress.notFound.length > 0) {
    fs.writeFileSync(path.join(__dirname, 'not-found.txt'), progress.notFound.join('\n'));
    console.log(`Songs not found saved to not-found.txt`);
  }

  if (progress.trackIds.length === 0) {
    console.log('No tracks to save. Exiting.');
    return;
  }

  // 5. Save in batches of 50
  console.log(`\nSaving ${progress.trackIds.length} tracks to Liked Songs...`);
  let saved = 0;
  for (let i = 0; i < progress.trackIds.length; i += SAVE_BATCH_SIZE) {
    const batch = progress.trackIds.slice(i, i + SAVE_BATCH_SIZE);
    let attempts = 0;
    while (attempts < 3) {
      try {
        await spotifyPut(token, '/v1/me/tracks', { ids: batch });
        saved += batch.length;
        console.log(`Saved ${saved}/${progress.trackIds.length} tracks...`);
        break;
      } catch(e) {
        if (e.retryAfter) {
          console.warn(`  Rate limited — waiting ${e.retryAfter}s...`);
          await sleep(e.retryAfter * 1000);
          attempts++;
        } else {
          console.error(`  Save error: ${e.message}`);
          break;
        }
      }
    }
    if (i + SAVE_BATCH_SIZE < progress.trackIds.length) await sleep(500);
  }

  console.log(`\nDone! ${saved} songs added to Liked Songs.`);

  // Clean up progress file on success
  fs.unlinkSync(PROGRESS_FILE);
}

main().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
