const corsHeaders = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const SYNC_INTERVAL_MS = 15 * 60 * 1000;
const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;
const META_CACHE_KEY = "sync-meta-v7";
const ALLOWED_CATEGORIES = new Set(["Official", "Games", "Community", "Industry"]);

const BLOCKED_WORDS = [
  "fuck", "fucking", "fucker", "fucked", "shit", "shitting", "bitch", "bitches",
  "asshole", "bastard", "dick", "cock", "pussy", "cunt", "whore", "slut",
  "fag", "faggot", "nigger", "nigga", "retard", "kys", "suicide",
  "porn", "hentai", "nsfw", "nude", "nudes", "sex", "rape",
  "nga", "ngas", "fk", "fck", "fkn", "fku", "fking", "fkin", "ffs", "stfu",
  "shi", "shyt", "sh1t", "btch", "bch", "b1tch", "ashole", "azz", "dck", "cnt",
  "kms"
];

const BLOCKED_PHRASES = [
  "free robux",
  "robux generator",
  "discord.gg/",
  "t.me/",
  "bit.ly/",
  "kill yourself",
  "kill urself"
];

const ROBLOX_ENTITY_REGEX = /\b(roblox|robux|devforum|rdc|david baszucki|luau|bloxy|blox fruits|dress to impress|adopt me|brookhaven|doors|dandy'?s world|fisch|blade ball)\b/i;
const NEWS_SIGNAL_REGEX = /\b(news|update|updates|announcement|announced|breaking|just|changed|change|removed|remove|added|add|banned|ban|deleted|shutdown|shutting down|drama|situation|controversy|leak|leaked|policy|safety|age check|ai|hack|hacked|outage|down|official|feature|lawsuit|sued|ceo|statement|warning|scam|slop|event|the hunt|egg hunt|fixing|ruined|mistake|exposed|returning|returns|confirm|confirmed|codes)\b/i;
const GAMEPLAY_ONLY_REGEX = /\b(roleplay|funny moments|24 hours|100 days|trolling|hide and seek|try not to laugh|let'?s play|nothing got cleaned)\b/i;

const CURATED_GAMES = [
  {
    id: "dress-to-impress",
    name: "Dress to Impress",
    developer: "Dress to Impress Group",
    placeUrl: "https://www.roblox.com/games/15101393044",
    description: "Compete in timed runway competitions, customize chic outfits, and climb styling tiers.",
    keywords: ["dress to impress", "dti"],
    category: "Games",
    genre: "Fashion / Social"
  },
  {
    id: "blox-fruits",
    name: "Blox Fruits",
    developer: "Gamer Robot Inc",
    placeUrl: "https://www.roblox.com/games/2753915549",
    description: "Master swordsmanship, discover mystical Devil Fruits, and sail challenging seas in this anime adventure.",
    keywords: ["blox fruits", "devil fruit"],
    category: "Games",
    genre: "Action / RPG"
  },
  {
    id: "adopt-me",
    name: "Adopt Me!",
    developer: "Uplift Games",
    placeUrl: "https://www.roblox.com/games/920587237",
    description: "Hatch, raise, and trade cute pets, design custom homes, and explore Adoption Island with friends.",
    keywords: ["adopt me"],
    category: "Games",
    genre: "Roleplay / Simulation"
  },
  {
    id: "brookhaven-rp",
    name: "Brookhaven RP",
    developer: "Wolfpaq",
    placeUrl: "https://www.roblox.com/games/4924922222",
    description: "A premier open-ended hangout roleplay experience featuring custom properties, vehicles, and neighborhoods.",
    keywords: ["brookhaven"],
    category: "Games",
    genre: "Town & City / Roleplay"
  },
  {
    id: "doors",
    name: "DOORS",
    developer: "LSPLASH",
    placeUrl: "https://www.roblox.com/games/6516141723",
    description: "A celebrated first-person roguelite horror experience maneuvering through randomized hotel rooms.",
    keywords: ["doors", "lsplash"],
    category: "Games",
    genre: "Horror / Roguelite"
  },
  {
    id: "dandys-world",
    name: "Dandy's World",
    developer: "BlushCrunch Studio",
    placeUrl: "https://www.roblox.com/games/16281002047",
    description: "A cooperative mascot-survival horror challenge navigating Gardenview floors while collecting research tapes.",
    keywords: ["dandy's world", "dandys world"],
    category: "Games",
    genre: "Co-op / Horror"
  },
  {
    id: "fisch",
    name: "Fisch",
    developer: "Wooz Studios",
    placeUrl: "https://www.roblox.com/games/16732694052",
    description: "Cast deep-water lines, explore weather-beaten islands, and complete expansive marine bestiaries.",
    keywords: ["fisch"],
    category: "Games",
    genre: "Adventure / Exploration"
  },
  {
    id: "blade-ball",
    name: "Blade Ball",
    developer: "Wiggity.",
    placeUrl: "https://www.roblox.com/games/13772394625",
    description: "Reflex-heavy arena sports combat deflecting accelerating homing balls with special abilities.",
    keywords: ["blade ball"],
    category: "Games",
    genre: "Combat / Arena"
  }
];

const DEFAULT_POLL = {
  id: "poll-2026-v2",
  question: "What is the most exciting area of Roblox development right now?",
  options: [
    "Next-Gen Engine Physics & High-Fidelity Motion",
    "Independent Creator Studios & Economy Expansion",
    "Prompt-to-Experience AI Tools (Roblox Build)",
    "Enhanced Platform Security & Real-Time Moderation"
  ]
};

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function normalizeForFilter(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/@/g, "a")
    .replace(/\$/g, "s")
    .replace(/!/g, "i");
}

function containsBadContent(...fields) {
  const combined = fields.filter(Boolean).join(" ");
  const lower = combined.toLowerCase();
  const normalized = normalizeForFilter(combined);

  for (const phrase of BLOCKED_PHRASES) {
    if (lower.includes(phrase) || normalized.includes(phrase)) return true;
  }

  for (const word of BLOCKED_WORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(lower) || regex.test(normalized)) return true;
  }

  if (/\bn[\s._*~-]*g[\s._*~-]*a\b/i.test(lower)) return true;
  if (/\bf[\s._*~-]*k\b/i.test(lower)) return true;
  if (/\bs[\s._*~-]*h[\s._*~-]*i\b/i.test(lower)) return true;
  if (/(.)\1{8,}/.test(combined)) return true;

  return false;
}

function sanitizeImageUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:") return null;
    return u.href.slice(0, 500);
  } catch {
    return null;
  }
}

function hashString(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function decodeEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function stripTags(html) {
  const decoded = decodeEntities(html);
  return decodeEntities(decoded.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function htmlToParagraphs(html) {
  const withBreaks = String(html || "")
    .replace(/<\/(p|h1|h2|h3|h4|li|div|blockquote)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeEntities(withBreaks)
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0)
    .slice(0, 25);
}

function pickBestSummary(paragraphs, fallback) {
  const skip = new Set(["key takeaways", "overview", "summary", "introduction", "table of contents"]);
  const good = paragraphs.find(
    (p) => !skip.has(p.toLowerCase().replace(/:$/, "")) && p.length >= 25
  );
  return (good || paragraphs[0] || fallback || "Read the complete report on BLOX DAILY.").slice(0, 220);
}

function extractBestImageFromHtml(html) {
  const matches = String(html || "").matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi);
  for (const m of matches) {
    const tag = m[0];
    const src = m[1];
    if (!src) continue;
    if (/class=["'][^"']*emoji/i.test(tag)) continue;
    if (/\/images\/emoji|twemoji|avatar|site-icon/i.test(src)) continue;
    try {
      const u = new URL(src, "https://devforum.roblox.com");
      if (u.protocol === "https:") return u.href;
    } catch {}
  }
  return null;
}

function getRobloxImage(topic) {
  if (topic.image_url) {
    try {
      const u = new URL(topic.image_url, "https://devforum.roblox.com");
      if (u.protocol === "https:") return u.href;
    } catch {}
  }
  if (topic.thumbnails?.[0]?.url) {
    try {
      const u = new URL(topic.thumbnails[0].url, "https://devforum.roblox.com");
      if (u.protocol === "https:") return u.href;
    } catch {}
  }
  const cooked = topic.post_stream?.posts?.[0]?.cooked;
  if (cooked) return extractBestImageFromHtml(cooked);
  return null;
}

function classifyHeadline(title, defaultCategory) {
  const lower = String(title || "").toLowerCase();
  if (/(earnings|stock|rblx|acquisition|acquires|partnership|partner|revenue|investor|ceo|ipo|valuation|studio raises|business|brand integration|legal|lawsuit)/.test(lower)) {
    return "Industry";
  }
  if (/(creator|community|youtuber|streamer|devforum|ugc|developer awards|innovation awards|contest|kreekcraft|flamingo|thinknoodles|itsfunneh|inquisitormaster|sharkblox|chizeled|parlo|reddit)/.test(lower)) {
    return "Community";
  }
  if (/(update|patch|codes|event|season|winter|halloween|easter|release|experience|simulator|dress to impress|blox fruits|adopt me|doors|fisch|dandy'?s world|blade ball)/.test(lower)) {
    return "Games";
  }
  return defaultCategory;
}

function isWithinSixMonths(isoDate) {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return true;
  return ts >= Date.now() - SIX_MONTHS_MS;
}

function getTitleTokens(title) {
  return new Set(
    String(title || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function areTitlesDuplicate(t1, t2) {
  const s1 = getTitleTokens(t1);
  const s2 = getTitleTokens(t2);
  if (!s1.size || !s2.size) return false;
  let intersection = 0;
  for (const w of s1) {
    if (s2.has(w)) intersection++;
  }
  const similarity = intersection / Math.min(s1.size, s2.size);
  return similarity >= 0.7;
}

// 1. Roblox Official DevForum Feeds
async function fetchDevForumFeed(url, sourceLabel, defaultCategory) {
  const res = await fetch(url, {
    headers: { "User-Agent": "BloxDailyBot/7.0", "Accept": "application/json" },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`DevForum HTTP ${res.status}`);
  const data = await res.json();

  const topics = (data.topic_list?.topics || [])
    .filter((t) => !t.pinned_globally && t.title && !t.title.startsWith("About the "))
    .slice(0, 12);

  const items = topics.map((topic) => ({
    id: "roblox-" + topic.id,
    topicId: topic.id,
    title: topic.title,
    imageUrl: getRobloxImage(topic),
    category: defaultCategory,
    sourceType: "official",
    author: "Roblox",
    summary: stripTags(topic.excerpt || "Official Roblox Developer Forum announcement."),
    content: [stripTags(topic.excerpt || "Click below to read the full official announcement.")],
    source: sourceLabel,
    sourceUrl: `https://devforum.roblox.com/t/${topic.slug}/${topic.id}`,
    publishedAt: topic.created_at || topic.bumped_at || new Date().toISOString(),
    views: topic.views || 0
  }));

  await Promise.allSettled(
    items.slice(0, 4).map(async (item) => {
      const r = await fetch(`https://devforum.roblox.com/t/${item.topicId}.json`, {
        headers: { "User-Agent": "BloxDailyBot/7.0", "Accept": "application/json" },
        signal: AbortSignal.timeout(4500)
      });
      if (!r.ok) return;
      const fullTopic = await r.json();
      if (!item.imageUrl) {
        const img = getRobloxImage(fullTopic);
        if (img) item.imageUrl = img;
      }
      const cooked = fullTopic.post_stream?.posts?.[0]?.cooked;
      if (cooked) {
        const paras = htmlToParagraphs(cooked);
        item.summary = pickBestSummary(paras, item.summary);
        if (paras.length) item.content = paras;
      }
    })
  );

  return items.filter((i) => isWithinSixMonths(i.publishedAt));
}

// 2. YouTube Roblox News Channels
async function resolveYouTubeChannelId(db, handleOrId) {
  if (/^UC[\w-]{20,}$/.test(handleOrId)) return handleOrId;
  const cacheKey = `yt-cid-${handleOrId.toLowerCase()}`;
  const cached = await db
    .prepare("SELECT payload_json FROM news_cache WHERE cache_key = ?")
    .bind(cacheKey)
    .first();
  if (cached?.payload_json) return cached.payload_json;

  const res = await fetch(`https://www.youtube.com/${handleOrId}`, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; BloxDailyBot/7.0)" },
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return null;
  const html = await res.text();
  const match = html.match(/"externalId"\s*:\s*"(UC[\w-]{20,})"/) ||
                html.match(/channel_id=(UC[\w-]{20,})/);
  if (!match) return null;

  await db
    .prepare(`
      INSERT INTO news_cache (cache_key, payload_json, fetched_at)
      VALUES (?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at
    `)
    .bind(cacheKey, match[1], Date.now())
    .run();

  return match[1];
}

function isRobloxNewsVideo(title, descLines, isDedicatedNewsChannel = false) {
  const topDesc = descLines.join(" ").slice(0, 220);
  const combined = `${title} ${topDesc}`;
  if (GAMEPLAY_ONLY_REGEX.test(title) && !/\b(news|update|announcement)\b/i.test(title)) {
    return false;
  }
  if (isDedicatedNewsChannel) {
    return ROBLOX_ENTITY_REGEX.test(combined) || NEWS_SIGNAL_REGEX.test(title);
  }
  return ROBLOX_ENTITY_REGEX.test(combined) && NEWS_SIGNAL_REGEX.test(combined);
}

async function fetchYouTubeFeed(db, handleOrId, label, category, isDedicatedNewsChannel = false) {
  const channelId = await resolveYouTubeChannelId(db, handleOrId);
  if (!channelId) throw new Error(`Could not resolve ${label}`);

  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {
    headers: { "User-Agent": "BloxDailyBot/7.0" },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`YouTube HTTP ${res.status}`);
  const xml = await res.text();

  const entries = xml.match(/<entry>([\s\S]*?)<\/entry>/gi) || [];
  const items = [];

  for (const entry of entries.slice(0, 15)) {
    if (items.length >= 10) break;
    const getTag = (tag) => {
      const m = entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1] : "";
    };
    const videoId = stripTags(getTag("yt:videoId"));
    const title = stripTags(getTag("title"));
    const linkMatch = entry.match(/<link[^>]+href=["']([^"']+)["']/i);
    const link = linkMatch ? linkMatch[1] : (videoId ? `https://www.youtube.com/watch?v=${videoId}` : "");
    const publishedAt = stripTags(getTag("published")) || new Date().toISOString();
    const author = stripTags(getTag("name")) || label;
    const thumbMatch = entry.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i);
    const imageUrl = thumbMatch ? thumbMatch[1] : (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null);
    const rawDesc = decodeEntities(getTag("media:description"));
    const descLines = rawDesc
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^https?:\/\/\S+$/i.test(l))
      .slice(0, 8);

    if (!title || !link || link.includes("/shorts/") || !isWithinSixMonths(publishedAt)) continue;
    if (!isRobloxNewsVideo(title, descLines, isDedicatedNewsChannel)) continue;

    const summary = descLines[0]
      ? descLines[0].slice(0, 210)
      : `Roblox news analysis and update report from ${author} on YouTube.`;

    items.push({
      id: `yt-${videoId || hashString(link)}`,
      title,
      imageUrl,
      category: classifyHeadline(title, category),
      sourceType: "youtube",
      author,
      summary,
      content: descLines.length
        ? [...descLines, `Watch the full video report by ${author} on YouTube at the link below.`]
        : [`Roblox news video upload from ${author}. Watch on YouTube.`],
      source: `${author} (YouTube)`,
      sourceUrl: link,
      publishedAt,
      views: 500
    });
  }

  return items;
}

// 3. Reddit (r/roblox & r/robloxgamedev)
async function fetchRedditFeed(subreddit, sourceLabel, defaultCategory) {
  const res = await fetch(`https://www.reddit.com/r/${subreddit}/hot.json?limit=25`, {
    headers: { "User-Agent": "web:blox-daily:v7.0 (by /u/bloxdaily)" },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`Reddit HTTP ${res.status}`);
  const data = await res.json();
  const children = data?.data?.children || [];
  const items = [];

  for (const c of children) {
    const p = c?.data;
    if (!p || p.stickied || p.over_18 || !p.title) continue;

    const flair = String(p.link_flair_text || "").toLowerCase();
    if (/meme|shitpost|avatar|art|creation|showcase|help|question/.test(flair)) continue;

    const isNewsPost =
      /news|update|announcement|discussion|meta|drama|official|psa/.test(flair) ||
      (p.score >= 40 && NEWS_SIGNAL_REGEX.test(p.title));

    if (!isNewsPost) continue;

    const publishedAt = new Date((p.created_utc || Date.now() / 1000) * 1000).toISOString();
    if (!isWithinSixMonths(publishedAt)) continue;

    let imageUrl = null;
    const previewUrl = p.preview?.images?.[0]?.source?.url;
    if (previewUrl) {
      imageUrl = sanitizeImageUrl(decodeEntities(previewUrl));
    } else if (/\.(jpg|jpeg|png|webp)(\?.*)?$/i.test(p.url || "")) {
      imageUrl = sanitizeImageUrl(p.url);
    }

    const bodyText = decodeEntities(p.selftext || "").trim();
    const paras = bodyText
      ? bodyText.split(/\n{2,}/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 12)
      : [`Community news discussion on r/${subreddit} (${p.score || 0} upvotes, ${p.num_comments || 0} comments).`];

    items.push({
      id: `rd-${p.id}`,
      title: decodeEntities(p.title),
      imageUrl,
      category: classifyHeadline(p.title, defaultCategory),
      sourceType: "reporting",
      author: `u/${p.author || "redditor"}`,
      summary: (paras[0] || `Top discussion on r/${subreddit}.`).slice(0, 210),
      content: paras,
      source: sourceLabel,
      sourceUrl: `https://www.reddit.com${p.permalink}`,
      publishedAt,
      views: Math.max(200, (p.score || 0) * 5)
    });

    if (items.length >= 10) break;
  }

  return items;
}

// 4. Google News RSS Feeds
async function fetchGoogleNewsRss(query, defaultCategory, fallbackSource) {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetch(rssUrl, {
    headers: { "User-Agent": "BloxDailyBot/7.0" },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`RSS HTTP ${res.status}`);
  const xml = await res.text();

  const items = [];
  const blocks = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];

  for (const block of blocks.slice(0, 10)) {
    const getTag = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1] : "";
    };

    let title = stripTags(getTag("title"));
    const link = stripTags(getTag("link"));
    const pubDate = stripTags(getTag("pubDate"));
    const publisher = stripTags(getTag("source")) || fallbackSource;
    const rawDesc = getTag("description");
    const cleanDesc = stripTags(rawDesc);

    if (publisher && title.endsWith(` - ${publisher}`)) {
      title = title.slice(0, -(` - ${publisher}`).length).trim();
    }
    if (!title || !/^https?:\/\//i.test(link)) continue;

    const publishedAt = pubDate ? new Date(pubDate).toISOString() : new Date().toISOString();
    if (!isWithinSixMonths(publishedAt)) continue;

    const category = classifyHeadline(title, defaultCategory);
    const decodedDesc = decodeEntities(rawDesc);
    const imgMatch = decodedDesc.match(/<img[^>]+src=["']([^"']+)["']/i);
    const imageUrl = imgMatch && /^https:\/\//i.test(imgMatch[1]) ? imgMatch[1] : null;

    const isJustTitle =
      !cleanDesc ||
      cleanDesc.length < 35 ||
      cleanDesc.toLowerCase().includes(title.toLowerCase().slice(0, 24));

    const summaryText = isJustTitle
      ? `Independent Roblox reporting from ${publisher}. Open the original source to read the complete story.`
      : cleanDesc.slice(0, 200);

    items.push({
      id: `press-${hashString(link)}`,
      title,
      imageUrl,
      category,
      sourceType: "reporting",
      author: publisher,
      summary: summaryText,
      content: [
        summaryText,
        `Published by ${publisher}. Click "Open Original Source" below to read the complete article on ${publisher}'s website.`
      ],
      source: publisher,
      sourceUrl: link,
      publishedAt,
      views: 400
    });
  }

  return items;
}

async function syncAllSourcesIntoD1(db, forceRefresh = false) {
  const metaRow = await db
    .prepare("SELECT payload_json, fetched_at FROM news_cache WHERE cache_key = ?")
    .bind(META_CACHE_KEY)
    .first();

  if (!forceRefresh && metaRow && Date.now() - metaRow.fetched_at < SYNC_INTERVAL_MS) {
    return JSON.parse(metaRow.payload_json);
  }

  const results = await Promise.allSettled([
    fetchDevForumFeed("https://devforum.roblox.com/c/updates/announcements/36.json", "Roblox Announcements", "Official"),
    fetchDevForumFeed("https://devforum.roblox.com/c/updates.json", "Roblox Platform Updates", "Official"),
    fetchYouTubeFeed(db, "@SharkBlox", "SharkBlox", "Community", true),
    fetchYouTubeFeed(db, "@Chizeled", "Chizeled", "Community", true),
    fetchYouTubeFeed(db, "@Parlo", "Parlo", "Community", true),
    fetchYouTubeFeed(db, "UCxsk7hqE_CwZWGEJEkGanbA", "KreekCraft", "Community", false),
    fetchYouTubeFeed(db, "@flamingo", "Flamingo", "Community", false),
    fetchYouTubeFeed(db, "UChd1FPXykD4pust3ljzq6hQ", "Thinknoodles", "Community", false),
    fetchYouTubeFeed(db, "@ItsFunneh", "ItsFunneh", "Community", false),
    fetchYouTubeFeed(db, "@InquisitorMaster", "InquisitorMaster", "Community", false),
    fetchRedditFeed("roblox", "Reddit r/roblox", "Community"),
    fetchRedditFeed("robloxgamedev", "Reddit r/robloxgamedev", "Industry"),
    fetchGoogleNewsRss("Roblox game update OR codes OR event when:14d", "Games", "Gaming Press"),
    fetchGoogleNewsRss("Roblox KreekCraft OR Flamingo OR creator news when:21d", "Community", "Creator Press"),
    fetchGoogleNewsRss("Roblox studio OR partnership OR business OR stock when:21d", "Industry", "Industry Press")
  ]);

  const names = [
    "Official Announcements",
    "Platform Updates",
    "SharkBlox News (YT)",
    "Chizeled News (YT)",
    "Parlo News (YT)",
    "KreekCraft News (YT)",
    "Flamingo News (YT)",
    "Thinknoodles News (YT)",
    "ItsFunneh News (YT)",
    "InquisitorMaster News (YT)",
    "Reddit r/roblox",
    "Reddit r/robloxgamedev",
    "Roblox Games Press",
    "Creator Press",
    "Industry Press"
  ];

  const sourcesStatus = [];
  const toSave = [];

  results.forEach((r, idx) => {
    if (r.status === "fulfilled") {
      sourcesStatus.push({ name: names[idx], ok: true, count: r.value.length });
      for (const item of r.value) {
        // Deduplicate using token similarity
        const duplicate = toSave.some((existing) => areTitlesDuplicate(existing.title, item.title));
        if (!duplicate) {
          toSave.push(item);
        }
      }
    } else {
      sourcesStatus.push({ name: names[idx], ok: false, count: 0 });
    }
  });

  if (toSave.length > 0) {
    const stmts = toSave.map((item) =>
      db.prepare(`
        INSERT INTO news_articles (
          id, title, image_url, category, source_type, author,
          summary, content_json, source, source_url, published_at, views
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          image_url = COALESCE(excluded.image_url, news_articles.image_url),
          summary = excluded.summary,
          content_json = excluded.content_json,
          views = MAX(news_articles.views, excluded.views)
      `).bind(
        item.id,
        item.title,
        item.imageUrl || null,
        item.category,
        item.sourceType,
        item.author,
        item.summary,
        JSON.stringify(item.content || []),
        item.source,
        item.sourceUrl || "",
        item.publishedAt,
        item.views || 0
      )
    );
    await db.batch(stmts);
  }

  // 6-Month archive retention
  const cutoffIso = new Date(Date.now() - SIX_MONTHS_MS).toISOString();
  await db.batch([
    db.prepare("DELETE FROM news_articles WHERE published_at < ?").bind(cutoffIso),
    db.prepare("DELETE FROM stories WHERE publishedAt < ?").bind(cutoffIso),
    db.prepare("DELETE FROM comments WHERE createdAt < ?").bind(cutoffIso),
    db.prepare("DELETE FROM poll_votes WHERE created_at < ?").bind(cutoffIso)
  ]);

  const meta = {
    fetchedAt: Date.now(),
    sourcesStatus
  };

  await db
    .prepare(`
      INSERT INTO news_cache (cache_key, payload_json, fetched_at)
      VALUES (?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        fetched_at = excluded.fetched_at
    `)
    .bind(META_CACHE_KEY, JSON.stringify(meta), meta.fetchedAt)
    .run();

  return meta;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      await env.DB.batch([
        env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS stories (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            author TEXT NOT NULL,
            summary TEXT NOT NULL,
            body TEXT NOT NULL,
            imageUrl TEXT,
            publishedAt TEXT NOT NULL
          )
        `),
        env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS comments (
            id TEXT PRIMARY KEY,
            articleId TEXT NOT NULL,
            author TEXT NOT NULL,
            text TEXT NOT NULL,
            createdAt TEXT NOT NULL
          )
        `),
        env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS news_cache (
            cache_key TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            fetched_at INTEGER NOT NULL
          )
        `),
        env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS news_articles (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            image_url TEXT,
            category TEXT NOT NULL,
            source_type TEXT NOT NULL,
            author TEXT NOT NULL,
            summary TEXT NOT NULL,
            content_json TEXT NOT NULL,
            source TEXT NOT NULL,
            source_url TEXT NOT NULL,
            published_at TEXT NOT NULL,
            views INTEGER NOT NULL DEFAULT 0
          )
        `),
        env.DB.prepare(`
          CREATE INDEX IF NOT EXISTS idx_news_published
          ON news_articles(published_at DESC)
        `),
        env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS poll_votes (
            id TEXT PRIMARY KEY,
            poll_id TEXT NOT NULL,
            option_idx INTEGER NOT NULL,
            voter_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
          )
        `),
        env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS article_reactions (
            article_id TEXT NOT NULL,
            reaction TEXT NOT NULL,
            count INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (article_id, reaction)
          )
        `)
      ]);

      try {
        await env.DB.prepare("ALTER TABLE stories ADD COLUMN imageUrl TEXT").run();
      } catch {}

      // Robots.txt for SEO
      if (path === "/robots.txt") {
        const body = `User-agent: *\nAllow: /\nSitemap: https://${url.host}/sitemap.xml\n`;
        return new Response(body, { headers: { "Content-Type": "text/plain" } });
      }

      // Sitemap.xml for SEO
      if (path === "/sitemap.xml") {
        const rows = await env.DB.prepare("SELECT id, published_at FROM news_articles ORDER BY published_at DESC LIMIT 60").all();
        const urlsXml = (rows.results || []).map((r) => `
          <url>
            <loc>https://${url.host}/#article/${encodeURIComponent(r.id)}</loc>
            <lastmod>${r.published_at.slice(0, 10)}</lastmod>
            <changefreq>daily</changefreq>
          </url>
        `).join("");
        const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          <url>
            <loc>https://${url.host}/</loc>
            <changefreq>hourly</changefreq>
            <priority>1.0</priority>
          </url>
          ${urlsXml}
        </urlset>`;
        return new Response(sitemap, { headers: { "Content-Type": "application/xml" } });
      }

      // 1. Curated Games Directory
      if (path === "/api/games" && request.method === "GET") {
        return reply({ games: CURATED_GAMES });
      }

      // 2. Daily Briefing Generation (60-second catchup)
      if (path === "/api/briefing" && request.method === "GET") {
        const [offRow, gameRow, commRow] = await Promise.all([
          env.DB.prepare("SELECT * FROM news_articles WHERE category = 'Official' ORDER BY published_at DESC LIMIT 1").first(),
          env.DB.prepare("SELECT * FROM news_articles WHERE category = 'Games' ORDER BY published_at DESC LIMIT 1").first(),
          env.DB.prepare("SELECT * FROM news_articles WHERE category IN ('Community', 'Industry') ORDER BY published_at DESC LIMIT 1").first()
        ]);
        const briefingItems = [offRow, gameRow, commRow].filter(Boolean);
        return reply({
          date: new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }),
          items: briefingItems
        });
      }

      // 3. Shared Community Poll
      if (path === "/api/poll" && request.method === "GET") {
        const countsRes = await env.DB
          .prepare("SELECT option_idx, COUNT(*) as cnt FROM poll_votes WHERE poll_id = ? GROUP BY option_idx")
          .bind(DEFAULT_POLL.id)
          .all();

        const votesMap = {};
        let total = 0;
        for (const row of countsRes.results || []) {
          votesMap[row.option_idx] = Number(row.cnt || 0);
          total += Number(row.cnt || 0);
        }

        const optionsWithVotes = DEFAULT_POLL.options.map((opt, i) => ({
          text: opt,
          votes: votesMap[i] || 0,
          pct: total > 0 ? Math.round(((votesMap[i] || 0) / total) * 100) : 0
        }));

        return reply({
          poll: {
            id: DEFAULT_POLL.id,
            question: DEFAULT_POLL.question,
            options: optionsWithVotes,
            totalVotes: total
          }
        });
      }

      if (path === "/api/poll/vote" && request.method === "POST") {
        const data = await request.json();
        const pollId = String(data.pollId || DEFAULT_POLL.id);
        const optionIdx = Number(data.optionIdx);
        const voterToken = String(data.voterToken || "").trim().slice(0, 64);

        if (Number.isNaN(optionIdx) || optionIdx < 0 || optionIdx >= DEFAULT_POLL.options.length) {
          return reply({ error: "Invalid option selected." }, 400);
        }

        const clientIp = request.headers.get("cf-connecting-ip") || "0.0.0.0";
        const voterHash = hashString(`${voterToken}-${clientIp}-${pollId}`);

        const existing = await env.DB
          .prepare("SELECT id FROM poll_votes WHERE poll_id = ? AND voter_hash = ?")
          .bind(pollId, voterHash)
          .first();

        if (existing) {
          return reply({ error: "You have already cast a vote in this poll!" }, 400);
        }

        await env.DB
          .prepare("INSERT INTO poll_votes (id, poll_id, option_idx, voter_hash, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), pollId, optionIdx, voterHash, new Date().toISOString())
          .run();

        return reply({ success: true });
      }

      // 4. Reactions
      if (path === "/api/reactions" && request.method === "GET") {
        const articleId = (url.searchParams.get("articleId") || "").trim();
        const rows = await env.DB.prepare("SELECT reaction, count FROM article_reactions WHERE article_id = ?").bind(articleId).all();
        const reactions = { hyped: 0, insightful: 0, agree: 0 };
        for (const r of rows.results || []) {
          reactions[r.reaction] = Number(r.count || 0);
        }
        return reply({ reactions });
      }

      if (path === "/api/reactions" && request.method === "POST") {
        const data = await request.json();
        const articleId = String(data.articleId || "").trim();
        const reaction = String(data.reaction || "").trim().toLowerCase();
        if (!["hyped", "insightful", "agree"].includes(reaction) || !articleId) {
          return reply({ error: "Invalid reaction." }, 400);
        }

        await env.DB.prepare(`
          INSERT INTO article_reactions (article_id, reaction, count)
          VALUES (?, ?, 1)
          ON CONFLICT(article_id, reaction) DO UPDATE SET count = count + 1
        `).bind(articleId, reaction).run();

        return reply({ success: true });
      }

      // 5. News Feed
      if (path === "/api/news" && request.method === "GET") {
        const forceRefresh = url.searchParams.get("refresh") === "1";
        const meta = await syncAllSourcesIntoD1(env.DB, forceRefresh);

        const [archiveRes, storiesRes, countsRes] = await Promise.all([
          env.DB.prepare("SELECT * FROM news_articles ORDER BY published_at DESC LIMIT 200").all(),
          env.DB.prepare("SELECT * FROM stories ORDER BY publishedAt DESC LIMIT 30").all(),
          env.DB.prepare("SELECT articleId, COUNT(*) AS cnt FROM comments GROUP BY articleId").all()
        ]);

        const commentCounts = {};
        for (const row of countsRes.results || []) {
          commentCounts[row.articleId] = Number(row.cnt || 0);
        }

        const archivedArticles = (archiveRes.results || []).map((r) => ({
          id: r.id,
          title: r.title,
          imageUrl: r.image_url || null,
          category: r.category,
          sourceType: r.source_type,
          author: r.author,
          summary: r.summary,
          content: JSON.parse(r.content_json || "[]"),
          source: r.source,
          sourceUrl: r.source_url,
          publishedAt: r.published_at,
          views: r.views || 0,
          isCommunity: false
        }));

        const communityArticles = (storiesRes.results || []).map((s) => ({
          ...s,
          category: ALLOWED_CATEGORIES.has(s.category) ? s.category : "Community",
          sourceType: "community",
          imageUrl: s.imageUrl || null,
          content: s.body.split(/\n+/).filter(Boolean),
          source: "BLOX DAILY Community",
          sourceUrl: "",
          isCommunity: true,
          views: 0
        }));

        const articles = [...archivedArticles, ...communityArticles]
          .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
          .map((item) => ({
            ...item,
            commentCount: commentCounts[item.id] ?? 0
          }));

        return reply({
          articles,
          sourcesStatus: [
            ...meta.sourcesStatus,
            { name: "BLOX DAILY Community", ok: true, count: communityArticles.length }
          ],
          fetchedAt: new Date(meta.fetchedAt).toISOString()
        });
      }

      // 6. Single Article
      if (path === "/api/article" && request.method === "GET") {
        const id = (url.searchParams.get("id") || "").trim();

        try {
          await env.DB.prepare("UPDATE news_articles SET views = views + 1 WHERE id = ?").bind(id).run();
        } catch {}

        const archived = await env.DB
          .prepare("SELECT * FROM news_articles WHERE id = ?")
          .bind(id)
          .first();

        if (archived) {
          return reply({
            id: archived.id,
            title: archived.title,
            imageUrl: archived.image_url || null,
            category: archived.category,
            sourceType: archived.source_type,
            author: archived.author,
            summary: archived.summary,
            content: JSON.parse(archived.content_json || "[]"),
            source: archived.source,
            sourceUrl: archived.source_url,
            publishedAt: archived.published_at,
            isCommunity: false,
            views: (archived.views || 0) + 1
          });
        }

        const story = await env.DB.prepare("SELECT * FROM stories WHERE id = ?").bind(id).first();
        if (!story) return reply({ error: "Story not found" }, 404);

        return reply({
          ...story,
          category: ALLOWED_CATEGORIES.has(story.category) ? story.category : "Community",
          sourceType: "community",
          imageUrl: story.imageUrl || null,
          content: story.body.split(/\n+/).filter(Boolean),
          source: "BLOX DAILY Community",
          sourceUrl: "",
          isCommunity: true,
          views: 0
        });
      }

      // 7. Comments
      if (path === "/api/comments" && request.method === "GET") {
        const result = await env.DB.prepare(
          "SELECT * FROM comments WHERE articleId = ? ORDER BY createdAt DESC LIMIT 100"
        ).bind(url.searchParams.get("articleId")).all();

        return reply({ comments: result.results });
      }

      if (path === "/api/comments" && request.method === "POST") {
        const data = await request.json();

        if (!data.articleId || !data.author || !data.text ||
            data.author.length > 40 || data.text.length > 2000) {
          return reply({ error: "Invalid comment." }, 400);
        }

        if (containsBadContent(data.author, data.text)) {
          return reply({
            error: "Blocked by safety filter. Please keep BLOX DAILY respectful and free of profanity or slang bypasses."
          }, 400);
        }

        const comment = {
          id: crypto.randomUUID(),
          articleId: data.articleId,
          author: data.author.trim(),
          text: data.text.trim(),
          createdAt: new Date().toISOString()
        };

        await env.DB.prepare(
          "INSERT INTO comments (id, articleId, author, text, createdAt) VALUES (?, ?, ?, ?, ?)"
        ).bind(comment.id, comment.articleId, comment.author, comment.text, comment.createdAt).run();

        return reply({ comment });
      }

      // 8. Story Submission
      if (path === "/api/submit" && request.method === "POST") {
        const data = await request.json();

        if (!data.title || !data.author || !data.summary || !data.body ||
            data.title.length > 140 || data.author.length > 40 ||
            data.summary.length > 280 || data.body.length > 5000) {
          return reply({ error: "Invalid story." }, 400);
        }

        if (containsBadContent(data.title, data.author, data.summary, data.body)) {
          return reply({
            error: "Blocked by safety filter. Please remove profanity, slang bypasses, or spam links."
          }, 400);
        }

        const safeImage = sanitizeImageUrl(data.imageUrl);
        const category = ALLOWED_CATEGORIES.has(data.category) ? data.category : "Community";

        const story = {
          id: crypto.randomUUID(),
          title: data.title.trim(),
          category,
          author: data.author.trim(),
          summary: data.summary.trim(),
          body: data.body.trim(),
          imageUrl: safeImage,
          publishedAt: new Date().toISOString()
        };

        await env.DB.prepare(
          "INSERT INTO stories (id, title, category, author, summary, body, imageUrl, publishedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(
          story.id,
          story.title,
          story.category,
          story.author,
          story.summary,
          story.body,
          story.imageUrl,
          story.publishedAt
        ).run();

        return reply({ story });
      }

      if (path.startsWith("/api/")) {
        return reply({ error: "Not found" }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (error) {
      return reply({ error: "Backend error: " + error.message }, 500);
    }
  }
};
