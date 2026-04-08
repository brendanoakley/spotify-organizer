# Spotify Organizer

A personal tool for organizing and importing a Spotify music library. Includes a web UI for sorting liked songs into playlists, and scripts for bulk-importing songs from a text file.

---

## Features

- **Web UI** — Browse and categorize your liked songs into auto-sorted playlists by genre/artist
- **Bulk Import** — Import thousands of songs from a plain text file into your Spotify library
- **Resume Support** — Import progress is saved after every song, so interruptions don't lose work
- **Rate Limit Safe** — 4 second delay between requests to stay within Spotify's dev mode limits
- **Smart Search** — Strips `[Explicit]`, `[Remaster]`, `[feat. X]` tags before searching to maximize match rate

---

## Setup

### 1. Create a Spotify App

1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
2. Create a new app
3. Add `http://127.0.0.1:8888/callback` as a Redirect URI
4. Add yourself as a user under **User Management**
5. Copy your **Client ID** and **Client Secret**

### 2. Configure Credentials

Open `server.js` and update lines 7–8:

```js
const CLIENT_ID = 'your_client_id_here';
const CLIENT_SECRET = 'your_client_secret_here';
```

### 3. Install & Run

No dependencies required — uses Node.js built-ins only.

```bash
node server.js
```

Then open [http://127.0.0.1:8888](http://127.0.0.1:8888) and click **Login** to authenticate with Spotify.

---

## Importing Liked Songs

### Format

`liked-songs.txt` should have one song per line in the format:

```
Song Title - Artist Name
Another Song - Artist Name
```

### Run the import

```bash
caffeinate -i node import-liked-songs.js
```

- Searches Spotify for each song at 4 second intervals (~2.6 hours for 2345 songs)
- Saves progress to `import-progress.json` after every song
- Resumes automatically from where it left off if interrupted
- Songs that can't be found are saved to `not-found.txt`

### Save found songs to a playlist

```bash
node save-progress-to-playlist.js
```

Creates a new private playlist called **"Liked Songs Import"** with all found tracks. To add more songs to an existing playlist on subsequent runs, set `EXISTING_PLAYLIST_ID` at the top of the script.

---

## File Overview

| File | Description |
|------|-------------|
| `server.js` | Express-style HTTP server, Spotify OAuth, playlist creation logic |
| `index.html` | Web UI for browsing and sorting liked songs |
| `import-liked-songs.js` | Bulk import script — searches and saves songs from `liked-songs.txt` |
| `save-progress-to-playlist.js` | Saves found track IDs from progress file into a Spotify playlist |
| `create-70s-playlist.js` | One-off script to create a 70s playlist |
| `liked-songs.txt` | Input file — one `Title - Artist` per line |

---

## Notes

- Spotify's dev mode rate limit is roughly 700 requests per day. If you hit it, the script will pause and resume automatically, or you can stop and restart the next day — progress is always saved.
- `PUT /v1/me/tracks` (liked songs endpoint) is deprecated in dev mode as of February 2026. This tool saves to a playlist instead, which works fine.
- Extended quota mode (higher rate limits) is only available to organizations, not individual developers.
