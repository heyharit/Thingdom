const GIPHY_CLIENT_KEY = "sXpGFDGZs0Dv1mmNFvYaGUvYwKX0PWIh";

export function isDirectMediaUrl(url) {
  if (!url || typeof url !== "string") return false;
  return (
    /^https?:\/\/media[0-9]*\.giphy\.com\//i.test(url) ||
    /^https?:\/\/i\.giphy\.com\//i.test(url) ||
    /^https?:\/\/upload\.wikimedia\.org\//i.test(url) ||
    /^https?:\/\/.*\.(gif|jpg|jpeg|png|webp|avif)($|\?)/i.test(url.trim())
  );
}

/**
 * Ported MemeType smart input syntax parser:
 * - "chaos" -> { text: "chaos", query: "chaos", variant: 1 }
 * - "car_3" -> { text: "car", query: "car", variant: 3 }
 * - "mouse (computer mouse)_2" -> { text: "mouse", query: "computer mouse", variant: 2 }
 * - "idea | light bulb" -> { text: "idea", query: "light bulb", variant: 1 }
 */
export function parseVisualInput(raw) {
  let cleanRaw = (raw || "").trim();
  let variant = 1;

  const varMatch = cleanRaw.match(/^(.*?)[_]([1-9]|[1-4][0-9]|50)\s*$/);
  if (varMatch) {
    cleanRaw = varMatch[1].trim();
    variant = parseInt(varMatch[2], 10);
  }

  let text = cleanRaw;
  let query = cleanRaw;

  const parenMatch = cleanRaw.match(/^(.*?)\s*[[(](.*?)[\])]\s*$/);
  if (parenMatch) {
    text = parenMatch[1].trim();
    query = parenMatch[2].trim();
  } else if (cleanRaw.includes("|")) {
    const parts = cleanRaw.split("|");
    text = parts[0].trim();
    query = parts.slice(1).join("|").trim();
  }

  if (variant === 1) {
    const textVarMatch = text.match(/^(.*?)[_]([1-9]|[1-4][0-9]|50)\s*$/);
    if (textVarMatch) {
      text = textVarMatch[1].trim();
      variant = parseInt(textVarMatch[2], 10);
    }
  }

  return {
    text: text || query,
    query: query || text,
    variant,
  };
}

function mapGiphyItem(g, fallbackTitle) {
  const fh = g?.images?.fixed_height;
  const ds = g?.images?.downsized;
  const orig = g?.images?.original;
  const small = g?.images?.fixed_height_small;
  const chosen = fh?.url ? fh : ds?.url ? ds : orig;
  const url = chosen?.url || orig?.url || "";
  const width = Number(chosen?.width || orig?.width || 320) || 320;
  const height = Number(chosen?.height || orig?.height || 240) || 240;

  return {
    url,
    thumbUrl: small?.url || url,
    width,
    height,
    title: g?.title || fallbackTitle || "GIF",
    engine: "giphy",
  };
}

export async function searchGiphy(query) {
  const rawQ = (query || "").trim();
  if (!rawQ) return [];

  if (isDirectMediaUrl(rawQ)) {
    return [
      {
        url: rawQ,
        thumbUrl: rawQ,
        width: 320,
        height: 240,
        title: rawQ,
        engine: "giphy",
      },
    ];
  }

  // Support direct Giphy share URL or 15-22 char Giphy ID
  const giphyUrlMatch = rawQ.match(/giphy\.com\/gifs\/(?:.*-)?([a-zA-Z0-9]+)/i);
  const isDirectGiphyId = /^[a-zA-Z0-9]{15,22}$/.test(rawQ);
  const targetId = giphyUrlMatch ? giphyUrlMatch[1] : isDirectGiphyId ? rawQ : null;

  if (targetId) {
    try {
      const directRes = await fetch(
        `https://api.giphy.com/v1/gifs/${targetId}?api_key=${GIPHY_CLIENT_KEY}`
      );
      const directData = await directRes.json();
      if (directData?.data?.images) {
        return [mapGiphyItem(directData.data, rawQ)];
      }
    } catch {
      // fall back to search
    }
  }

  try {
    const cleanQ = encodeURIComponent(rawQ);
    const res = await fetch(
      `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_CLIENT_KEY}&q=${cleanQ}&limit=36&rating=r`
    );
    const data = await res.json();
    if (Array.isArray(data?.data) && data.data.length > 0) {
      return data.data.map((g) => mapGiphyItem(g, rawQ)).filter((v) => v.url);
    }

    const transRes = await fetch(
      `https://api.giphy.com/v1/gifs/translate?api_key=${GIPHY_CLIENT_KEY}&s=${cleanQ}`
    );
    const transData = await transRes.json();
    if (transData?.data?.images) {
      return [mapGiphyItem(transData.data, rawQ)].filter((v) => v.url);
    }
  } catch (err) {
    console.warn("[UnDooming Visuals] Giphy lookup notice:", err);
  }

  return [];
}

export async function searchWikipedia(query) {
  const rawQ = (query || "").trim();
  if (!rawQ) return [];
  const cleanQ = encodeURIComponent(rawQ);

  const mapPages = (pagesObj) =>
    Object.values(pagesObj || {})
      .filter((p) => p?.thumbnail?.source)
      .map((p) => ({
        url: p.thumbnail.source,
        thumbUrl: p.thumbnail.source,
        width: Number(p.thumbnail.width || 320) || 320,
        height: Number(p.thumbnail.height || 240) || 240,
        title: p.title || rawQ,
        engine: "wiki",
      }));

  try {
    const prefixUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages&pithumbsize=480&generator=prefixsearch&gpssearch=${cleanQ}&gpslimit=16`;
    const res = await fetch(prefixUrl);
    const data = await res.json();
    const hits = mapPages(data?.query?.pages);
    if (hits.length > 0) return hits;

    const fullUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages&pithumbsize=480&generator=search&gsrsearch=${cleanQ}&gsrlimit=12`;
    const fullRes = await fetch(fullUrl);
    const fullData = await fullRes.json();
    return mapPages(fullData?.query?.pages);
  } catch (err) {
    console.warn("[UnDooming Visuals] Wikipedia lookup notice:", err);
  }

  return [];
}

export async function fetchVisualVariants(query, engine = "giphy") {
  if (engine === "wiki") {
    const wiki = await searchWikipedia(query);
    if (wiki.length > 0) return wiki;
    return await searchGiphy(query);
  }
  const giphy = await searchGiphy(query);
  if (giphy.length > 0) return giphy;
  return await searchWikipedia(query);
}

/**
 * Compute crisp fitted canvas dimensions preserving natural GIF/photo aspect ratio.
 */
export function fitVisualSize(naturalW = 320, naturalH = 240, targetWidth = 280) {
  const safeW = Math.max(1, Number(naturalW) || 320);
  const safeH = Math.max(1, Number(naturalH) || 240);
  const ratio = safeH / safeW;
  const width = Math.round(targetWidth);
  const height = Math.max(110, Math.min(460, Math.round(width * ratio)));
  return { width, height };
}
