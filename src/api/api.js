const cheerio = require('cheerio');
const fetch = require('node-fetch');
const axios = require('axios');
const {url, searchUrl, directorioUrl, calenderUrl} = require('./urls');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const defaultHeaders = { 'User-Agent': USER_AGENT };


/****
 * @description Fetches the detail page of an anime and extracts
 *              synopsis, type, state, episode count & episode list.
 ***/
const animeContentHandler = async(id) => {
  const res = await fetch(`${url}${id}/`, { headers: defaultHeaders });
  const body = await res.text();
  const $ = cheerio.load(body);

  const sinopsis = $('.anime_info p').first().text().trim();
  let type = '';
  let state = '';
  let episodes_aired = '0';

  $('ul li').each((_index, element) => {
    const text = $(element).text().trim();
    if (text.startsWith('Tipo:')) {
      type = text.replace('Tipo:', '').trim();
    } else if (text.startsWith('Estado:')) {
      state = text.replace('Estado:', '').trim();
    } else if (text.startsWith('Episodios:')) {
      episodes_aired = text.replace('Episodios:', '').trim();
    }
  });

  const parsedEps = parseInt(episodes_aired, 10) || 0;
  const episodeList = Array.from({length: parsedEps}, (_v, k) => ({
    episode: k + 1,
    id: id
  }));

  return [{
    type,
    sinopsis,
    state,
    episodes: episodes_aired,
    episodeList
  }];
};


/****
 * @description Parses the embedded JSON from JKAnime's directorio page.
 *              The site injects `var animes = { ... };` into a <script> tag
 *              containing paginated results with full metadata.
 ***/
const getAnimesFromDirectorio = async(queryParams) => {
  const res = await fetch(`${directorioUrl}?${queryParams}`, { headers: defaultHeaders });
  const body = await res.text();
  const $ = cheerio.load(body);

  let animeData = [];
  $('script').each((_i, el) => {
    const text = $(el).html() || '';
    if (text.includes('var animes = {')) {
      const match = text.match(/var\s+animes\s*=\s*({[\s\S]*?});/);
      if (match) {
        try {
          const parsed = JSON.parse(match[1]);
          animeData = parsed.data || [];
        } catch(e) {
          console.error('Failed to parse directorio JSON:', e.message);
        }
      }
    }
  });

  return animeData.map(item => ({
    title: item.title,
    id: item.slug,
    poster: item.image,
    type: item.tipo || item.type,
    synopsis: item.synopsis,
    state: item.estado || item.status,
    url: item.url
  }));
};


/****
 * @description Scrapes the JKAnime homepage for recently added anime.
 *              Each card lives inside a `.p-3.d-flex` container that holds
 *              a `.custom_thumb_home` image block and a `.card-body-home` info block.
 ***/
const latestAnimeAdded = async() => {
  const res = await fetch(`${url}`, { headers: defaultHeaders });
  const body = await res.text();
  const $ = cheerio.load(body);
  const promises = [];
  $('.p-3.d-flex').has('.card-body-home').each(function (_index, element) {
    const $element = $(element);
    const title = $element.find('.card-body-home h5.card-title a').text().trim();
    const href = $element.find('.card-body-home h5.card-title a').attr('href');
    const id = href ? href.split('/')[3] : '';
    const poster = $element.find('.custom_thumb_home a img').attr('src');
    promises.push(animeContentHandler(id).then(extra => ({
      title: title,
      id: id,
      poster: poster,
      type: extra[0] ? extra[0].type : 'unknown',
      synopsis: extra[0] ? extra[0].sinopsis : 'unknown',
      state: extra[0] ? extra[0].state : 'unknown',
      episodes: extra[0] ? extra[0].episodes : 'unknown',
      episodeList: extra[0] ? extra[0].episodeList : 'unknown'
    })));
  });
  return await Promise.all(promises);
};


/****
 * @description Gets OVAs from the unified directorio endpoint.
 ***/
const getAnimeOvas = async (page) => {
  return getAnimesFromDirectorio(`tipo=ovas&p=${page}`);
};


/****
 * @description Gets movies from the unified directorio endpoint.
 ***/
const getAnimeMovies = async (page) => {
  return getAnimesFromDirectorio(`tipo=peliculas&p=${page}`);
};


/****
 * @description Gets anime filtered by genre from the directorio endpoint.
 ***/
const getAnimesByGender = async (gender, page) => {
  return getAnimesFromDirectorio(`genero=${gender}&p=${page}`);
};


/****
 * @description Gets anime filtered by starting letter from the directorio endpoint.
 ***/
const getAnimesListByLetter = async (letter, page) => {
  return getAnimesFromDirectorio(`letra=${letter}&p=${page}`);
};


/****
 * @description Searches for anime using the new query-param based search URL.
 *              Results are rendered server-side as `.anime__item` cards.
 ***/
const searchAnime = async (query) => {
  const res = await fetch(`${searchUrl}?q=${query}`, { headers: defaultHeaders });
  const body = await res.text();
  const $ = cheerio.load(body);
  const promises = [];

  $('.anime__item').each(function (_index, element) {
    const $element = $(element);
    const title = $element.find('.anime__item__text h5 a').text().trim();
    const href = $element.find('.anime__item__text h5 a').attr('href') || $element.find('a').first().attr('href');
    const id = href ? href.split('/')[3] : '';
    const poster = $element.find('.anime__item__pic.set-bg').attr('data-setbg');
    const typeInfo = [];
    $element.find('.anime__item__text ul li').each((_i, li) => {
      typeInfo.push($(li).text().trim());
    });

    promises.push(animeContentHandler(id).then(extra => ({
      title: title,
      id: id,
      poster: poster,
      type: typeInfo.join(' - ') || (extra[0] ? extra[0].type : 'unknown'),
      synopsis: extra[0] ? extra[0].sinopsis : 'unknown',
      state: extra[0] ? extra[0].state : 'unknown',
      episodes: extra[0] ? extra[0].episodes : 'unknown',
      episodeList: extra[0] ? extra[0].episodeList : null
    })));
  });
  return await Promise.all(promises);
};


/****
 * @description Extracts the video server URLs for a given anime episode.
 *              Fetches the episode page and parses two sources of video data:
 *              1) The inline `video[]` array containing iframe URLs for built-in players (Desu, Magi, etc.)
 *              2) The inline `var servers = [...]` JSON array with external streaming hosts
 *                 (Mega, Streamwish, VOE, Mixdrop, etc.) whose URLs are base64-encoded.
 *              Server names come from `<a class="servers btn-show" data-id="N">` buttons.
 ***/
async function getAnimeVideoByServer(id, chapter) {
  const { data } = await axios.get(`${url}${id}/${chapter}`, { headers: defaultHeaders });
  const $ = cheerio.load(data);

  // 1) Collect server names from the UI buttons (ordered by data-id)
  const serverNameMap = {};
  $('.bg-servers a[data-id]').each((_index, element) => {
    const $el = $(element);
    const dataId = parseInt($el.attr('data-id'), 10);
    const name = $el.text().trim();
    serverNameMap[dataId] = name;
  });

  // 2) Parse the inline video[] array from script tags
  const videoEntries = []; // { index, iframe }
  let externalServers = [];

  $('script').each((_i, el) => {
    const contents = $(el).html() || '';
    if (!contents.includes('var video = [];')) return;

    // Extract all video[N] = '<iframe ... src="URL" ...>' assignments
    const videoRegex = /video\[(\d+)\]\s*=\s*'<iframe[^>]+src="([^"]+)"/g;
    let match;
    while ((match = videoRegex.exec(contents)) !== null) {
      const idx = parseInt(match[1], 10);
      const iframeSrc = match[2];
      videoEntries.push({ index: idx, iframe: iframeSrc });
    }

    // Extract the inline var servers = [...] JSON (external hosts)
    const serversMatch = contents.match(/var\s+servers\s*=\s*(\[[\s\S]*?\]);/);
    if (serversMatch) {
      try {
        externalServers = JSON.parse(serversMatch[1]);
      } catch(e) {
        // malformed JSON, skip
      }
    }
  });

  // 3) Build the result list from inline video[] entries
  const serverList = [];
  for (const entry of videoEntries) {
    const name = serverNameMap[entry.index] || `Server ${entry.index}`;
    serverList.push({ server: name, video: entry.iframe });
  }

  // 4) Append external servers (decode base64 remote URLs)
  for (const ext of externalServers) {
    if (ext.server === 'Mediafire') continue; // skip direct download hosts
    let remoteUrl = ext.remote;
    try {
      remoteUrl = Buffer.from(ext.remote, 'base64').toString('utf-8').trim();
    } catch(e) {
      // keep raw value if base64 decode fails
    }
    serverList.push({ server: ext.server, video: remoteUrl });
  }

  return serverList;
}


/****
 * @description Gets the anime schedule for a given day of the week (1=Monday … 7=Sunday).
 *              Each day is rendered inside a `div.box.semana` container on the /horario/ page.
 ***/
const schedule = async(day) => {
  const res = await fetch(`${calenderUrl}`, { headers: defaultHeaders });
  const body = await res.text();
  const $ = cheerio.load(body);
  const promises = [];

  const dayBoxes = $('div.box.semana').not('.filtro');

  dayBoxes.eq(Number(day - 1)).each((_index, element) => {
    const $element = $(element);
    $element.find('.cajas div.box.img').each((_i, el) => {
      const $el = $(el);
      const title = $el.attr('title') || $el.find('img').attr('title') || '';
      const href = $el.find('.boxx a').attr('href') || $el.find('a').first().attr('href');
      const id = href ? href.split('/')[3] : '';
      const poster = $el.find('.boxx a img').attr('src') || $el.find('img').first().attr('src');

      promises.push(animeContentHandler(id).then(extra => ({
        title: title,
        id: id,
        poster: poster,
        type: extra[0] ? extra[0].type : null,
        synopsis: extra[0] ? extra[0].sinopsis : null,
        state: extra[0] ? extra[0].state : null,
        episodes: extra[0] ? extra[0].episodes : null,
        episodeList: extra[0] ? extra[0].episodeList : null
      })));
    });
  });

  return await Promise.all(promises);
};


module.exports = {
  latestAnimeAdded,
  getAnimeOvas,
  getAnimeMovies,
  getAnimesByGender,
  getAnimesListByLetter,
  searchAnime,
  getAnimeVideoByServer,
  schedule
};