const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const CLIENT_ID = '49a9f4ac3a1e438285b59b8c38ea9b26';
const CLIENT_SECRET = '4fa031c679644582b4a12a2304a915e0';
const REDIRECT_URI = 'http://127.0.0.1:8888/callback';
const PORT = 8888;

let accessToken = null;
let tokenExpiry = null;
let cachedBuild = null;

// ── Artist → playlist lookup ──────────────────────────────────────────────
// Covers every significant artist in the library. Unknown artists fall back
// to genre-based then metadata-based categorization.

const ARTIST_CATEGORIES = {
  // GYM & HYPE ────────────────────────────────────────────────────────────
  'travis scott': 'Gym & Hype',       'playboi carti': 'Gym & Hype',
  'future': 'Gym & Hype',             'lil uzi vert': 'Gym & Hype',
  'metro boomin': 'Gym & Hype',       '21 savage': 'Gym & Hype',
  'pop smoke': 'Gym & Hype',          'lil baby': 'Gym & Hype',
  'gunna': 'Gym & Hype',              'polo g': 'Gym & Hype',
  'trippie redd': 'Gym & Hype',       'baby keem': 'Gym & Hype',
  'jack harlow': 'Gym & Hype',        'nle choppa': 'Gym & Hype',
  'eminem': 'Gym & Hype',             'lil wayne': 'Gym & Hype',
  'drake': 'Gym & Hype',              'lil tecca': 'Gym & Hype',
  'roddy ricch': 'Gym & Hype',        'dababy': 'Gym & Hype',
  'central cee': 'Gym & Hype',        'dave': 'Gym & Hype',
  'rick ross': 'Gym & Hype',          'fivio foreign': 'Gym & Hype',
  'kodak black': 'Gym & Hype',        'sleepy hallow': 'Gym & Hype',
  '50 cent': 'Gym & Hype',            'mustard': 'Gym & Hype',
  'marlon craft': 'Gym & Hype',       'aaron may': 'Gym & Hype',
  'lucas home': 'Gym & Hype',         'mavi': 'Gym & Hype',
  'nemzzz': 'Gym & Hype',             'partynextdoor': 'Gym & Hype',
  'freddie gibbs': 'Gym & Hype',      'ynw melly': 'Gym & Hype',
  'nav': 'Gym & Hype',                'jid': 'Gym & Hype',
  "joey bada$$": 'Gym & Hype',        'big l': 'Gym & Hype',
  'cordae': 'Gym & Hype',             'wiz khalifa': 'Gym & Hype',
  'nettspend': 'Gym & Hype',          'rylo rodriguez': 'Gym & Hype',
  'calboy': 'Gym & Hype',             'blocboy jb': 'Gym & Hype',
  'internet money': 'Gym & Hype',     'luh dyl': 'Gym & Hype',
  'kota the friend': 'Gym & Hype',    'joyner lucas': 'Gym & Hype',
  'smokepurpp': 'Gym & Hype',         'g herbo': 'Gym & Hype',
  'king von': 'Gym & Hype',           'rich the kid': 'Gym & Hype',
  'rae sremmurd': 'Gym & Hype',       'offset': 'Gym & Hype',
  'quavo': 'Gym & Hype',              'migos': 'Gym & Hype',
  'lil mosey': 'Gym & Hype',          'lil skies': 'Gym & Hype',
  'ilovemakonnen': 'Gym & Hype',      'meek mill': 'Gym & Hype',
  'young thug': 'Gym & Hype',         'jackboys': 'Gym & Hype',
  'the scotts': 'Gym & Hype',         'xxxtentacion': 'Gym & Hype',
  'juice wrld': 'Gym & Hype',         'the kid laroi': 'Gym & Hype',
  '1nonly': 'Gym & Hype',             'lucki': 'Gym & Hype',
  'sofaygo': 'Gym & Hype',            'sheck wes': 'Gym & Hype',
  'yeat': 'Gym & Hype',               'lil tjay': 'Gym & Hype',
  'a boogie wit da hoodie': 'Gym & Hype', 'ski mask the slump god': 'Gym & Hype',
  'takeoff': 'Gym & Hype',            'mike dimes': 'Gym & Hype',
  'dro kenji': 'Gym & Hype',          'kordhell': 'Gym & Hype',
  'twisted': 'Gym & Hype',            'glorb': 'Gym & Hype',
  'wifisfuneral': 'Gym & Hype',       'aj tracey': 'Gym & Hype',
  'co cash': 'Gym & Hype',            'dj khaled': 'Gym & Hype',
  'arizona zervas': 'Gym & Hype',     'big sean': 'Gym & Hype',
  'a$ap ferg': 'Gym & Hype',          'dr. dre': 'Gym & Hype',
  'donda': 'Gym & Hype',              'omah lay': 'Gym & Hype',
  'isaiah rashad': 'Gym & Hype',      'ddg': 'Gym & Hype',
  'lil nas x': 'Gym & Hype',          '24kgoldn': 'Gym & Hype',
  'benny blanco': 'Gym & Hype',       'hotboii': 'Gym & Hype',
  'lil loaded': 'Gym & Hype',         'yung bleu': 'Gym & Hype',
  'g-unit': 'Gym & Hype',             'young m.a': 'Gym & Hype',
  'detahjae': 'Gym & Hype',           'lil yachty': 'Gym & Hype',
  'upincrypto': 'Gym & Hype',         'sqwoz bab': 'Gym & Hype',
  'quality control': 'Gym & Hype',    'dvrst': 'Gym & Hype',
  'stop me': 'Gym & Hype',            'nightvisiøn': 'Gym & Hype',
  "n!ghtvisiøn": 'Gym & Hype',

  // RAP & R&B ─────────────────────────────────────────────────────────────
  'kendrick lamar': 'Rap & R&B',      'j. cole': 'Rap & R&B',
  'mac miller': 'Rap & R&B',          'kid cudi': 'Rap & R&B',
  'frank ocean': 'Rap & R&B',         'tyler, the creator': 'Rap & R&B',
  'kanye west': 'Rap & R&B',          'a$ap rocky': 'Rap & R&B',
  'the weeknd': 'Rap & R&B',          'sza': 'Rap & R&B',
  'childish gambino': 'Rap & R&B',    'brent faiyaz': 'Rap & R&B',
  'daniel caesar': 'Rap & R&B',       'blood orange': 'Rap & R&B',
  '6lack': 'Rap & R&B',               'steve lacy': 'Rap & R&B',
  'masego': 'Rap & R&B',              'kali uchis': 'Rap & R&B',
  'sade': 'Rap & R&B',                'the internet': 'Rap & R&B',
  'miguel': 'Rap & R&B',              'burna boy': 'Rap & R&B',
  'leon bridges': 'Rap & R&B',        'sampha': 'Rap & R&B',
  'smino': 'Rap & R&B',               'navy blue': 'Rap & R&B',
  'outkast': 'Rap & R&B',             "jaÿ-z": 'Rap & R&B',
  'jay-z': 'Rap & R&B',               'tory lanez': 'Rap & R&B',
  'post malone': 'Rap & R&B',         'bryson tiller': 'Rap & R&B',
  'wzrd': 'Rap & R&B',                'slauson malone 1': 'Rap & R&B',
  'blu & exile': 'Rap & R&B',         'joji': 'Rap & R&B',
  '¥$': 'Rap & R&B',                  'Isaiah rashad': 'Rap & R&B',
  'coolio': 'Rap & R&B',

  // CHILL ─────────────────────────────────────────────────────────────────
  'tame impala': 'Chill',             'beach house': 'Chill',
  'mac demarco': 'Chill',             'vacations': 'Chill',
  'men i trust': 'Chill',             'hotel ugly': 'Chill',
  'rüfüs du sol': 'Chill',            'gorillaz': 'Chill',
  'empire of the sun': 'Chill',       'them & i': 'Chill',
  'bonobo': 'Chill',                  'clairo': 'Chill',
  'odesza': 'Chill',                  'slowdive': 'Chill',
  'beabadoobee': 'Chill',             'mild high club': 'Chill',
  'clams casino': 'Chill',            "sigur rós": 'Chill',
  'sports': 'Chill',                  'strawberry guy': 'Chill',
  'sagun': 'Chill',                   'dominic fike': 'Chill',
  'faye webster': 'Chill',            'hozier': 'Chill',
  'jvke': 'Chill',                    'novo amor': 'Chill',
  'mt. joy': 'Chill',                 'the shins': 'Chill',
  'pinegrove': 'Chill',               'eyedress': 'Chill',
  'turnover': 'Chill',                'balu brigada': 'Chill',
  'alex g': 'Chill',                  'surf curse': 'Chill',
  'kina': 'Chill',                    'flora cash': 'Chill',
  'patrick watson': 'Chill',          'vance joy': 'Chill',
  'role model': 'Chill',              'declan mckenna': 'Chill',
  'robert miles': 'Chill',            'daft punk': 'Chill',
  'dom dolla': 'Chill',               'kaskade': 'Chill',
  'flume': 'Chill',                   'noizu': 'Chill',
  'modjo': 'Chill',                   'thee sacred souls': 'Chill',
  'zach bryan': 'Chill',              'the drums': 'Chill',
  'beach weather': 'Chill',           'pale jay': 'Chill',
  'coyote theory': 'Chill',           'the marías': 'Chill',
  'richy mitch & the coal miners': 'Chill', 'riovaz': 'Chill',
  'aqualina': 'Chill',                'aurora': 'Chill',
  'djo': 'Chill',                     'pooka': 'Chill',
  'nao': 'Chill',                     'gæb': 'Chill',
  'odie': 'Chill',                    'serhat durmus': 'Chill',
  'admo': 'Chill',                    'alok': 'Chill',
  'milky chance': 'Chill',            'capital cities': 'Chill',
  'king geedorah': 'Chill',           'mf doom': 'Chill',
  'yogi lang': 'Chill',               'the neighbourhood': 'Chill',
  'malcolm todd': 'Chill',            'boywituke': 'Chill',
  'billie eilish': 'Chill',           'jaden': 'Chill',

  // EMOTIONAL ─────────────────────────────────────────────────────────────
  'd4vd': 'Emotional',                'sombr': 'Emotional',
  'coldplay': 'Emotional',            'lil peep': 'Emotional',
  'ekkstacy': 'Emotional',            'novulent': 'Emotional',
  'the smiths': 'Emotional',          'the fray': 'Emotional',
  'kodaline': 'Emotional',            'passenger': 'Emotional',
  'noah kahan': 'Emotional',          'keane': 'Emotional',
  'alec benjamin': 'Emotional',       'powfu': 'Emotional',
  'mazzy star': 'Emotional',          'wifiskeleton': 'Emotional',
  'elliot sutton': 'Emotional',       'sweet93': 'Emotional',
  'cottonwood firing squad': 'Emotional', 'kilu': 'Emotional',
  'the goo goo dolls': 'Emotional',   'tom odell': 'Emotional',

  // ROCK & ALT ────────────────────────────────────────────────────────────
  'nirvana': 'Rock & Alt',            'radiohead': 'Rock & Alt',
  'arctic monkeys': 'Rock & Alt',     'the strokes': 'Rock & Alt',
  'deftones': 'Rock & Alt',           'alice in chains': 'Rock & Alt',
  'soundgarden': 'Rock & Alt',        'cage the elephant': 'Rock & Alt',
  'two door cinema club': 'Rock & Alt', 'green day': 'Rock & Alt',
  'weezer': 'Rock & Alt',             'the verve': 'Rock & Alt',
  'kings of leon': 'Rock & Alt',      'kings of convenience': 'Rock & Alt',
  'of monsters and men': 'Rock & Alt', 'twenty one pilots': 'Rock & Alt',
  'bring me the horizon': 'Rock & Alt', 'three days grace': 'Rock & Alt',
  'five finger death punch': 'Rock & Alt', 'avenged sevenfold': 'Rock & Alt',
  'breaking benjamin': 'Rock & Alt',  'creed': 'Rock & Alt',
  'metallica': 'Rock & Alt',          'black sabbath': 'Rock & Alt',
  'system of a down': 'Rock & Alt',   'thirty seconds to mars': 'Rock & Alt',
  "guns n' roses": 'Rock & Alt',      '3 doors down': 'Rock & Alt',
  'staind': 'Rock & Alt',             'chevelle': 'Rock & Alt',
  'sleep token': 'Rock & Alt',        'interpol': 'Rock & Alt',
  'title fight': 'Rock & Alt',        'failure': 'Rock & Alt',
  'silversun pickups': 'Rock & Alt',  'lsd and the search for god': 'Rock & Alt',
  'bowery electric': 'Rock & Alt',    'the clash': 'Rock & Alt',
  'dropkick murphys': 'Rock & Alt',   'duster': 'Rock & Alt',
  'linkin park': 'Rock & Alt',        'slipknot': 'Rock & Alt',
  "bôa": 'Rock & Alt',                'ayron jones': 'Rock & Alt',
  'pixies': 'Rock & Alt',             'smashing pumpkins': 'Rock & Alt',

  // CLASSICS ──────────────────────────────────────────────────────────────
  'pink floyd': 'Classics',           'the police': 'Classics',
  'dire straits': 'Classics',         'neil young': 'Classics',
  'neil diamond': 'Classics',         'america': 'Classics',
  'fleetwood mac': 'Classics',        'the rolling stones': 'Classics',
  'bruce springsteen': 'Classics',    'the alan parsons project': 'Classics',
  'supertramp': 'Classics',           'genesis': 'Classics',
  'u2': 'Classics',                   'the who': 'Classics',
  'journey': 'Classics',              'boston': 'Classics',
  'ac/dc': 'Classics',                'scorpions': 'Classics',
  'bon jovi': 'Classics',             'def leppard': 'Classics',
  'van halen': 'Classics',            'billy joel': 'Classics',
  'billy idol': 'Classics',           'toto': 'Classics',
  'the beach boys': 'Classics',       'simon & garfunkel': 'Classics',
  'crowded house': 'Classics',        'foreigner': 'Classics',
  'reo speedwagon': 'Classics',       'europe': 'Classics',
  'survivor': 'Classics',             'whitesnake': 'Classics',
  'joan jett & the blackhearts': 'Classics', 'creedence clearwater revival': 'Classics',
  'the cars': 'Classics',             'peter gabriel': 'Classics',
  'bryan adams': 'Classics',          'rod stewart': 'Classics',
  'gordon lightfoot': 'Classics',     'gerry rafferty': 'Classics',
  "gilbert o'sullivan": 'Classics',   'phil collins': 'Classics',
  'simple minds': 'Classics',         'roxette': 'Classics',
  'richard marx': 'Classics',         'mötley crüe': 'Classics',
  'skid row': 'Classics',             'tracy chapman': 'Classics',
  '10cc': 'Classics',                 'april wine': 'Classics',
  'elton john': 'Classics',           'aerosmith': 'Classics',
  'moby': 'Classics',                 'no doubt': 'Classics',
  'imagine dragons': 'Classics',      'bruno mars': 'Classics',
  'the chainsmokers': 'Classics',     'lady gaga': 'Classics',
  'the mamas & the papas': 'Classics', 'cream': 'Classics',
  'sublime': 'Classics',              'the outfield': 'Classics',
  'kaleo': 'Classics',                'kenny loggins': 'Classics',
  'harold faltermeyer': 'Classics',   'michael bolton': 'Classics',
  'maroon 5': 'Classics',             'zedd': 'Classics',
  'selena gomez': 'Classics',         'david guetta': 'Classics',
  'calvin harris': 'Classics',        'bob sinclar': 'Classics',
  'dua lipa': 'Classics',             'tears for fears': 'Classics',
  'cutting crew': 'Classics',         'daryl hall & john oates': 'Classics',
  'yeah yeah yeahs': 'Classics',      'swedish house mafia': 'Classics',
  'stromae': 'Classics',              'zayn': 'Classics',
  'gesaffelstein': 'Classics',        'justice': 'Classics',
  'lloyd': 'Classics',                'neiked': 'Classics',
  'arcane': 'Classics',               'the technicolors': 'Classics',
  'hotel ugly': 'Chill',

  // STUDY & FOCUS ─────────────────────────────────────────────────────────
  'c418': 'Study & Focus',            'george frideric handel': 'Study & Focus',
  'hans zimmer': 'Study & Focus',     'gustavo santaolalla': 'Study & Focus',
  'gibran alcocer': 'Study & Focus',  'víkingur ólafsson': 'Study & Focus',
  'armando trovajoli': 'Study & Focus', 'stelvio cipriani': 'Study & Focus',
  'johannes bornlöf': 'Study & Focus', 'clavier': 'Study & Focus',
  'pianovus': 'Study & Focus',        'andrea vanzo': 'Study & Focus',
  'edith whiskers': 'Study & Focus',  'toshifumi hinata': 'Study & Focus',
  'laurindo almeida': 'Study & Focus', 'morunas': 'Study & Focus',
  'lucas cooper': 'Study & Focus',    'izmi maruf': 'Study & Focus',
  'alej': 'Study & Focus',            'andreas vollenweider': 'Study & Focus',
  'harmonium': 'Study & Focus',       'the caretaker': 'Study & Focus',
  'chilled pig': 'Study & Focus',     'sleep': 'Study & Focus',
  'approaching nirvana': 'Study & Focus',

  // LATE NIGHT ────────────────────────────────────────────────────────────
  'cigarettes after sex': 'Late Night', 'crystal castles': 'Late Night',
  'pastel ghost': 'Late Night',        'sidewalks and skeletons': 'Late Night',
  'molchat doma': 'Late Night',        'nbsplv': 'Late Night',
  'øfdream': 'Late Night',             'soft siren': 'Late Night',
  'enigma': 'Late Night',              'era': 'Late Night',
  'sleepthief': 'Late Night',          'mythos': 'Late Night',
  'les yeux sans visage': 'Late Night', 'mr.kitty': 'Late Night',
  'm83': 'Late Night',                 'yung lean': 'Late Night',
  'lxst cxntury': 'Late Night',        'interworld': 'Late Night',
  'highway gloom': 'Late Night',       'dxrk ダーク': 'Late Night',
  'two feet': 'Late Night',            'avenoir': 'Late Night',
  'jordan astra': 'Late Night',        'tony ann': 'Late Night',
  'øneheart': 'Late Night',            'messer chups': 'Late Night',
  'bishkek': 'Late Night',             'небо над головой': 'Late Night',
  'ploho': 'Late Night',               'sizor': 'Late Night',
  'may wave$': 'Late Night',           'pharaøh': 'Late Night',
  'kxllswxtch': 'Late Night',          'baltra': 'Late Night',
  'evilmane': 'Late Night',            '80purppp': 'Late Night',
  'corn wave': 'Late Night',           'venst': 'Late Night',
  'где фантом?': 'Late Night',         'наверное радость': 'Late Night',
  'alyans': 'Late Night',              'kino': 'Late Night',
  'pivax': 'Late Night',               'txmy': 'Late Night',
  'dream, ivory': 'Late Night',        'nxcre': 'Late Night',
  'kobzx2z': 'Late Night',             'vxllain': 'Late Night',
  'deprezz': 'Late Night',             'mikeeysmind': 'Late Night',
  'khxznq': 'Late Night',              'maksy.': 'Late Night',
  'fam0uz': 'Late Night',              'alex lemirage': 'Late Night',
  'marten lou': 'Late Night',          'underthebed': 'Late Night',
  'fraser canobie': 'Late Night',      'dj gummy bear': 'Late Night',
  'sign crushes motorist': 'Late Night', 'berlioz': 'Late Night',
  'stel leo': 'Late Night',            'cheriimoya': 'Late Night',
  'xcozso': 'Late Night',              'hypnotix!': 'Late Night',
  'swisssss': 'Late Night',            'agtha': 'Late Night',
  'jxndro': 'Late Night',              'twxny': 'Late Night',
  'glare': 'Late Night',               'bbygirl': 'Late Night',
  'sadsvit': 'Late Night',             'sadsv it': 'Late Night',
  'them & i': 'Late Night',            'bissect': 'Late Night',
  'lxst cxntury': 'Late Night',        'evilmane': 'Late Night',
};

// ── Helpers ───────────────────────────────────────────────────────────────

function spotifyRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 400) {
          reject(new Error(`Spotify ${res.statusCode} on ${options.path}: ${data}`));
        } else {
          try { resolve(data ? JSON.parse(data) : {}); }
          catch(e) { resolve({}); }
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function spotifyGet(endpoint) {
  return spotifyRequest({
    hostname: 'api.spotify.com',
    path: endpoint,
    method: 'GET',
    headers: { 'Authorization': `Bearer ${accessToken}` }
  });
}

async function spotifyPost(endpoint, body) {
  const bodyStr = JSON.stringify(body);
  return spotifyRequest({
    hostname: 'api.spotify.com',
    path: endpoint,
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr)
    }
  }, bodyStr);
}

function sendJSON(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

function sendHTML(res, filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(content);
}

// ── Fetch all liked songs ─────────────────────────────────────────────────

async function getAllLikedSongs() {
  let tracks = [];
  let nextUrl = '/v1/me/tracks?limit=50';
  while (nextUrl) {
    const data = await spotifyGet(nextUrl.replace('https://api.spotify.com', ''));
    tracks = tracks.concat(data.items);
    nextUrl = data.next;
    console.log(`Fetched ${tracks.length} / ${data.total} liked songs...`);
  }
  return tracks;
}

// ── Fetch artist genres (best-effort, 403-safe) ───────────────────────────

async function getArtistGenres(artistIds) {
  const genreMap = {};
  const unique = [...new Set(artistIds.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 50) {
    try {
      const batch = unique.slice(i, i + 50);
      const data = await spotifyGet(`/v1/artists?ids=${batch.join(',')}`);
      (data.artists || []).forEach(a => { if (a) genreMap[a.id] = a.genres || []; });
    } catch(e) {
      console.warn(`Genre batch ${i}-${i+50} unavailable: ${e.message.split(':')[0]}`);
    }
  }
  return genreMap;
}

// ── Categorize by genres (fallback when artist name not in lookup) ────────

function categorizeByGenres(genres) {
  const g = (genres || []).join(' ').toLowerCase();
  const has = (...t) => t.some(w => g.includes(w));

  if (has('metal', 'hardcore', 'punk', 'hip hop', 'hip-hop', 'rap', 'trap',
           'drill', 'edm', 'dubstep', 'drum and bass', 'hardstyle')) return 'Gym & Hype';
  if (has('r&b', 'neo soul', 'alternative r&b', 'conscious hip hop')) return 'Rap & R&B';
  if (has('indie pop', 'dream pop', 'shoegaze', 'chillwave', 'lo-fi',
           'psychedelic', 'indie folk', 'synth pop')) return 'Chill';
  if (has('sad', 'emo', 'slowcore', 'post-rock', 'ambient pop')) return 'Emotional';
  if (has('alternative', 'grunge', 'post-punk', 'indie rock', 'art rock')) return 'Rock & Alt';
  if (has('classic rock', 'soft rock', 'pop rock', 'new wave', 'arena rock')) return 'Classics';
  if (has('ambient', 'classical', 'instrumental', 'neoclassical')) return 'Study & Focus';
  if (has('darkwave', 'goth', 'industrial', 'dark', 'witch house')) return 'Late Night';
  return null; // signal to fall through to metadata
}

// ── Categorize by track metadata ──────────────────────────────────────────

function categorizeByMeta(track) {
  const pop  = track.popularity  ?? 50;
  const expl = track.explicit    ?? false;
  const dur  = track.duration_ms ?? 210000;

  if (expl && pop >= 60)               return 'Gym & Hype';
  if (expl && pop >= 30)               return 'Rap & R&B';
  if (pop >= 65 && !expl && dur < 270000) return 'Classics';
  if (pop >= 50 && !expl)              return 'Chill';
  if (dur > 380000 && !expl)           return 'Rock & Alt';
  if (pop < 25 && !expl)               return 'Study & Focus';
  if (pop < 40 && !expl)               return 'Late Night';
  return 'Chill';
}

// ── Master categorize function ────────────────────────────────────────────

function categorizeTrack(track, genreMap) {
  // 1. Artist name lookup (most reliable)
  const artistName = (track.artists?.[0]?.name || '').toLowerCase().trim();
  if (ARTIST_CATEGORIES[artistName]) return ARTIST_CATEGORIES[artistName];

  // 2. Genre-based (if Spotify returned genres)
  const artistId = track.artists?.[0]?.id;
  if (artistId && genreMap[artistId]) {
    const fromGenre = categorizeByGenres(genreMap[artistId]);
    if (fromGenre) return fromGenre;
  }

  // 3. Metadata fallback
  return categorizeByMeta(track);
}

// ── Build and cache all song data ─────────────────────────────────────────

async function buildSongData() {
  if (cachedBuild) return cachedBuild;

  console.log('Fetching liked songs...');
  const liked = await getAllLikedSongs();

  const artistIds = liked.map(i => i.track.artists[0]?.id).filter(Boolean);
  console.log('Fetching artist genres (best-effort)...');
  const genreMap = await getArtistGenres(artistIds);

  const songs = liked.map(item => {
    const track = item.track;
    return {
      id:       track.id,
      uri:      track.uri,
      name:     track.name,
      artist:   track.artists[0]?.name,
      category: categorizeTrack(track, genreMap)
    };
  });

  cachedBuild = { total: liked.length, songs };
  return cachedBuild;
}

// ── Create playlist on Spotify ────────────────────────────────────────────

async function createPlaylist(name, trackUris) {
  const playlist = await spotifyPost(`/v1/me/playlists`, {
    name,
    description: `Auto-sorted by Spotify Organizer · ${trackUris.length} tracks`,
    public: true
  });
  for (let i = 0; i < trackUris.length; i += 100) {
    await spotifyPost(`/v1/playlists/${playlist.id}/items`, {
      uris: trackUris.slice(i, i + 100)
    });
  }
  return playlist;
}

// ── Server ────────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' });
    res.end(); return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    sendHTML(res, path.join(__dirname, 'index.html')); return;
  }

  if (pathname === '/api/token') {
    sendJSON(res, { token: accessToken }); return;
  }

  if (pathname === '/callback') {
    const code = parsed.query.code;
    if (!code) { res.writeHead(400); res.end('No code'); return; }
    const body = new URLSearchParams({
      grant_type: 'authorization_code', code,
      redirect_uri: REDIRECT_URI, client_id: CLIENT_ID, client_secret: CLIENT_SECRET
    }).toString();
    try {
      const tokenData = await spotifyRequest({
        hostname: 'accounts.spotify.com', path: '/api/token', method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }
      }, body);
      accessToken = tokenData.access_token;
      tokenExpiry = Date.now() + (tokenData.expires_in * 1000);
      cachedBuild = null;
      console.log('✓ Authenticated with Spotify');
      res.writeHead(302, { Location: '/?auth=success' }); res.end();
    } catch(e) { console.error('Auth error:', e.message); res.writeHead(500); res.end('Auth failed'); }
    return;
  }

  if (pathname === '/api/status') {
    sendJSON(res, { authenticated: !!accessToken && Date.now() < tokenExpiry }); return;
  }

  if (pathname === '/api/login') {
    const scopes = 'user-library-read user-library-modify playlist-modify-public playlist-modify-private user-read-private';
    const loginUrl = `https://accounts.spotify.com/authorize?response_type=code&client_id=${CLIENT_ID}&scope=${encodeURIComponent(scopes)}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&show_dialog=true`;
    sendJSON(res, { url: loginUrl }); return;
  }

  if (pathname === '/api/debug') {
    if (!accessToken) { sendJSON(res, { error: 'Not authenticated' }, 401); return; }
    const results = {};
    for (const [key, path] of [['me','/v1/me'],['tracks','/v1/me/tracks?limit=1'],['artists','/v1/artists?ids=4NHQUkpP4TCVWhPADIe8G3']]) {
      try { await spotifyGet(path); results[key] = 'ok'; }
      catch(e) { results[key] = e.message; }
    }
    sendJSON(res, results); return;
  }

  if (pathname === '/api/analyze') {
    if (!accessToken) { sendJSON(res, { error: 'Not authenticated' }, 401); return; }
    try {
      const { total, songs } = await buildSongData();
      const categories = {};
      songs.forEach(s => {
        if (!categories[s.category]) categories[s.category] = [];
        categories[s.category].push(s);
      });
      const summary = Object.entries(categories)
        .sort((a, b) => b[1].length - a[1].length)
        .map(([name, tracks]) => ({
          name, count: tracks.length,
          tracks: tracks.slice(0, 5).map(({ name, artist }) => ({ name, artist }))
        }));
      sendJSON(res, { total, categories: summary });
    } catch(e) { console.error(e.message); sendJSON(res, { error: e.message }, 500); }
    return;
  }

  if (pathname === '/api/create-playlists' && req.method === 'POST') {
    if (!accessToken) { sendJSON(res, { error: 'Not authenticated' }, 401); return; }
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { selected } = JSON.parse(body);
        const { songs } = await buildSongData();
        const categories = {};
        songs.forEach(s => {
          if (!categories[s.category]) categories[s.category] = [];
          categories[s.category].push(s.uri);
        });
        const created = [];
        for (const catName of selected) {
          if (!categories[catName]?.length) continue;
          console.log(`Creating playlist: ${catName} (${categories[catName].length} tracks)`);
          const pl = await createPlaylist(catName, categories[catName]);
          created.push({ name: catName, url: pl.external_urls.spotify, count: categories[catName].length });
        }
        sendJSON(res, { created });
      } catch(e) { console.error(e.message); sendJSON(res, { error: e.message }, 500); }
    });
    return;
  }

  if (pathname === '/api/all-songs') {
    if (!accessToken) { sendJSON(res, { error: 'Not authenticated' }, 401); return; }
    try {
      const { total, songs } = await buildSongData();
      sendJSON(res, { total, songs: songs.map(({ id, name, artist, category }) => ({ id, name, artist, category })) });
    } catch(e) { console.error(e.message); sendJSON(res, { error: e.message }, 500); }
    return;
  }

  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n🎵 Spotify Organizer running at http://127.0.0.1:${PORT}`);
  console.log('Open that URL in your browser to get started.\n');
});
