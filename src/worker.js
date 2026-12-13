const corsHeaders = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const SYNC_INTERVAL_MS = 15 * 60 * 1000;
const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;
const META_CACHE_KEY = "sync-meta-v9";
const ALLOWED_CATEGORIES = new Set(["Official", "Games", "Community", "Industry"]);
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
  "free robux", "robux generator", "discord.gg/", "t.me/", "bit.ly/",
  "tinyurl.com/", "kill yourself", "kill urself", "buy cheap robux",
  "subscribe to my channel", "use my star code", "claim free"
];

const ROBLOX_ENTITY_REGEX = /\b(roblox|robux|devforum|rdc|david baszucki|luau|bloxy|blox fruits|dress to impress|adopt me|brookhaven|doors|dandy'?s world|fisch|blade ball|studio)\b/i;
const NEWS_SIGNAL_REGEX = /\b(news|update|updates|announcement|announced|breaking|just|changed|change|removed|remove|added|add|banned|ban|deleted|shutdown|shutting down|drama|situation|controversy|leak|leaked|policy|safety|age check|ai|hack|hacked|outage|down|official|feature|lawsuit|sued|ceo|statement|warning|scam|slop|event|the hunt|egg hunt|fixing|ruined|mistake|exposed|returning|returns|confirm|confirmed|codes)\b/i;
const GAMEPLAY_ONLY_REGEX = /\b(roleplay|funny moments|24 hours|100 days|trolling|hide and seek|try not to laugh|let'?s play|nothing got cleaned)\b/i;

const CURATED_GAMES = [
  { id: "dress-to-impress", name: "Dress to Impress", developer: "Dress to Impress Group", placeUrl: "https://www.roblox.com/games/15101393044", description: "Compete in timed runway competitions, customize chic outfits, and climb styling tiers.", keywords: ["dress to impress", "dti"], category: "Games", genre: "Fashion / Social" },
  { id: "blox-fruits", name: "Blox Fruits", developer: "Gamer Robot Inc", placeUrl: "https://www.roblox.com/games/2753915549", description: "Master swordsmanship, discover mystical Devil Fruits, and sail challenging seas in this anime adventure.", keywords: ["blox fruits", "devil fruit"], category: "Games", genre: "Action / RPG" },
  { id: "adopt-me", name: "Adopt Me!", developer: "Uplift Games", placeUrl: "https://www.roblox.com/games/920587237", description: "Hatch, raise, and trade cute pets, design custom homes, and explore Adoption Island with friends.", keywords: ["adopt me"], category: "Games", genre: "Roleplay / Simulation" },
  { id: "brookhaven-rp", name: "Brookhaven RP", developer: "Wolfpaq", placeUrl: "https://www.roblox.com/games/4924922222", description: "A premier open-ended hangout roleplay experience featuring custom properties, vehicles, and neighborhoods.", keywords: ["brookhaven"], category: "Games", genre: "Town & City / Roleplay" },
  { id: "doors", name: "DOORS", developer: "LSPLASH", placeUrl: "https://www.roblox.com/games/6516141723", description: "A celebrated first-person roguelite horror experience maneuvering through randomized hotel rooms.", keywords: ["doors", "lsplash"], category: "Games", genre: "Horror / Roguelite" },
  { id: "dandys-world", name: "Dandy's World", developer: "BlushCrunch Studio", placeUrl: "https://www.roblox.com/games/16281002047", description: "A cooperative mascot-survival horror challenge navigating Gardenview floors while collecting research tapes.", keywords: ["dandy's world", "dandys world"], category: "Games", genre: "Co-op / Horror" },
  { id: "fisch", name: "Fisch", developer: "Wooz Studios", placeUrl: "https://www.roblox.com/games/16732694052", description: "Cast deep-water lines, explore weather-beaten islands, and complete expansive marine bestiaries.", keywords: ["fisch"], category: "Games", genre: "Adventure / Exploration" },
  { id: "blade-ball", name: "Blade Ball", developer: "Wiggity.", placeUrl: "https://www.roblox.com/games/13772394625", description: "Reflex-heavy arena sports combat deflecting accelerating homing balls with special abilities.", keywords: ["blade ball"], category: "Games", genre: "Combat / Arena" }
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

function reply(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, ...extraHeaders } });
}

function normalizeForFilter(text) {
  return String(text || "").toLowerCase()
    .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e")
    .replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t")
    .replace(/@/g, "a").replace(/\$/g, "s").replace(/!/g, "i");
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

function validateHttpUrl(raw, requireHttps = false) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return { valid: true, url: null };
  try {
    const u = new URL(trimmed);
    const allowed = requireHttps ? (u.protocol === "https:") : (u.protocol === "http:" || u.protocol === "https:");
    if (!allowed || u.username || u.password) return { valid: false, reason: "URL must use http/https without credentials." };
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname) || u.hostname === "localhost") {
      return { valid: false, reason: "Direct IP or localhost URLs are not allowed." };
    }
    const lowerHref = u.href.toLowerCase();
    if (/(bit\.ly|tinyurl\.com|t\.me|discord\.gg|grabify|iplogger|robux.*gen)/.test(lowerHref)) {
      return { valid: false, reason: "URL shorteners and suspicious domains are blocked." };
    }
    return { valid: true, url: u.href.slice(0, 500) };
  } catch {
    return { valid: false, reason: "Invalid URL format." };
  }
}

function hashString(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function constantTimeEqual(a, b) {
  const strA = String(a || "");
  const strB = String(b || "");
  const len = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (let i = 0; i < len; i++) {
    diff |= (strA.charCodeAt(i) || 0) ^ (strB.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function signAdminCookie(secret, expiresAt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(expiresAt)));
  const sigHex = [...new Uint8Array(sigBuf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${expiresAt}.${sigHex}`;
}

async function verifyAdminCookie(request, env) {
  if (!env.ADMIN_KEY) return false;
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)blox_admin=([^;]+)/);
  if (!match) return false;
  const parts = decodeURIComponent(match[1]).split(".");
  if (parts.length !== 2) return false;
  const expiresAt = Number(parts[0]);
  if (!expiresAt || Date.now() > expiresAt) return false;
  const expected = await signAdminCookie(env.ADMIN_KEY, expiresAt);
  return constantTimeEqual(`${parts[0]}.${parts[1]}`, expected);
}

async function checkRateLimit(db, key, maxRequests, windowMs) {
  const now = Date.now();
  const row = await db.prepare("SELECT count, window_start FROM rate_limits WHERE key = ?").bind(key).first();
  if (!row || now - row.window_start > windowMs) {
    await db.prepare(`
      INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
      ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start
    `).bind(key, now).run();
    return { allowed: true };
  }
  if (row.count >= maxRequests) {
    return { allowed: false };
  }
  await db.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").bind(key).run();
  return { allowed: true };
}

function getTitleTokens(title) {
  return new Set(String(title || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter((w) => w.length > 2));
}

function areTitlesDuplicate(t1, t2) {
  const s1 = getTitleTokens(t1), s2 = getTitleTokens(t2);
  if (!s1.size || !s2.size) return false;
  let intersection = 0;
  for (const w of s1) if (s2.has(w)) intersection++;
  return (intersection / Math.min(s1.size, s2.size)) >= 0.7;
}

// AI AutoModerator (Server-side only)
async function runAutoModerator(db, env, sub, excludeId = null) {
  // 1. Deterministic Abuse & Spam Checks
  if (containsBadContent(sub.title, sub.author, sub.summary, sub.body)) {
    return { status: "rejected", reason: "Blocked profanity, slurs, abusive language, or spam phrases.", source: "rule_filter" };
  }

  const letters = sub.body.replace(/[^a-zA-Z]/g, "");
  const upperCount = (letters.match(/[A-Z]/g) || []).length;
  if (letters.length > 30 && upperCount / letters.length > 0.7) {
    return { status: "rejected", reason: "Rejected for excessive ALL-CAPS / spam formatting.", source: "rule_filter" };
  }

  // 2. Link Safety Checks
  if (sub.rawSourceUrl) {
    const srcCheck = validateHttpUrl(sub.rawSourceUrl, false);
    if (!srcCheck.valid) {
      return { status: "rejected", reason: `Invalid or unsafe source URL: ${srcCheck.reason}`, source: "rule_filter" };
    }
  }
  if (sub.rawImageUrl) {
    const imgCheck = validateHttpUrl(sub.rawImageUrl, true);
    if (!imgCheck.valid) {
      return { status: "rejected", reason: `Unsafe image URL: ${imgCheck.reason}`, source: "rule_filter" };
    }
  }

  // 3. Duplicate Submission Check against D1 stories & news_articles
  const [recentStories, recentNews] = await Promise.all([
    db.prepare("SELECT id, title FROM stories ORDER BY publishedAt DESC LIMIT 50").all(),
    db.prepare("SELECT title FROM news_articles ORDER BY published_at DESC LIMIT 60").all()
  ]);

  const existingTitles = [
    ...(recentStories.results || []).filter((r) => r.id !== excludeId).map((r) => r.title),
    ...(recentNews.results || []).map((r) => r.title)
  ];

  if (existingTitles.some((t) => areTitlesDuplicate(t, sub.title))) {
    return { status: "rejected", reason: "Duplicate or near-duplicate of an existing story on BLOX DAILY.", source: "rule_filter" };
  }

  // 4. Cloudflare Workers AI Evaluation (Safe fallback to 'pending' if unavailable)
  if (!env.AI) {
    return {
      status: "pending",
      reason: "Held for human moderator review (Workers AI binding is not configured yet).",
      source: "fallback_hold"
    };
  }

  const prompt = `You are the strict AI AutoModerator for BLOX DAILY, a Roblox news platform.
Classify this submission into ONE decision: "approved", "needs_review", or "rejected".
Rules:
- Reject ("rejected") if: spam, advertisement, self-promotion, completely unrelated to Roblox, abusive/toxic, gibberish, or obvious trolling/hoax.
- Hold ("needs_review") if: uncertain, makes major breaking platform/policy/financial/drama claims without verifiable proof, contains unverified accusations against creators/studios, or relies on an unverified external link. NEVER approve just because a URL is provided.
- Approve ("approved") ONLY if: clearly about Roblox, safe, respectful, coherent, non-promotional, and either well-attributed or clearly framed community news/commentary.

Headline: ${sub.title}
Category: ${sub.category}
Summary: ${sub.summary}
Source URL: ${sub.sourceUrl || "None"}
Body: ${sub.body.slice(0, 1500)}

Reply ONLY with valid JSON: {"decision":"approved|needs_review|rejected","reason":"concise 1-sentence explanation"}`;

  try {
    const aiRes = await env.AI.run("@cf/zai-org/glm-4.7-flash", {
      messages: [
        { role: "system", content: "You are a strict JSON-only news moderation classifier." },
        { role: "user", content: prompt }
      ],
      max_tokens: 180,
      temperature: 0.1
    });

    const rawText = aiRes?.response || aiRes?.choices?.[0]?.message?.content || "";
    const jsonMatch = String(rawText).match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Unparseable AI response");

    const parsed = JSON.parse(jsonMatch[0]);
    const decision = String(parsed.decision || "").toLowerCase().trim();
    const reason = String(parsed.reason || "").trim().slice(0, 260) || "Reviewed by AI AutoModerator.";

    if (decision === "approved") return { status: "approved", reason, source: "ai_automod" };
    if (decision === "rejected") return { status: "rejected", reason, source: "ai_automod" };
    return { status: "pending", reason, source: "ai_automod" };
  } catch {
    return {
      status: "pending",
      reason: "Held for human moderator review (AI AutoModerator temporarily unavailable).",
      source: "fallback_hold"
    };
  }
}

// Helper Functions for News Ingestion
function decodeEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();
}

function stripTags(html) {
  const decoded = decodeEntities(html);
  return decodeEntities(decoded.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function htmlToParagraphs(html) {
  const withBreaks = String(html || "")
    .replace(/<\/(p|h1|h2|h3|h4|li|div|blockquote)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ");
  return decodeEntities(withBreaks).split(/\n{2,}/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 25);
}

function pickBestSummary(paragraphs, fallback) {
  const skip = new Set(["key takeaways", "overview", "summary", "introduction", "table of contents"]);
  const good = paragraphs.find((p) => !skip.has(p.toLowerCase().replace(/:$/, "")) && p.length >= 25);
  return (good || paragraphs[0] || fallback || "Read the complete report on BLOX DAILY.").slice(0, 220);
}

function extractBestImageFromHtml(html) {
  const matches = String(html || "").matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi);
  for (const m of matches) {
    const tag = m[0], src = m[1];
    if (!src || /class=["'][^"']*emoji/i.test(tag) || /\/images\/emoji|twemoji|avatar|site-icon/i.test(src)) continue;
    try {
      const u = new URL(src, "https://devforum.roblox.com");
      if (u.protocol === "https:") return u.href;
    } catch {}
  }
  return null;
}

function getRobloxImage(topic) {
  for (const raw of [topic.image_url, topic.thumbnails?.[0]?.url]) {
    if (raw) {
      try {
        const u = new URL(raw, "https://devforum.roblox.com");
        if (u.protocol === "https:") return u.href;
      } catch {}
    }
  }
  const cooked = topic.post_stream?.posts?.[0]?.cooked;
  return cooked ? extractBestImageFromHtml(cooked) : null;
}

function classifyHeadline(title, defaultCategory) {
  const lower = String(title || "").toLowerCase();
  if (/(earnings|stock|rblx|acquisition|acquires|partnership|partner|revenue|investor|ceo|ipo|valuation|studio raises|business|brand integration|legal|lawsuit)/.test(lower)) return "Industry";
  if (/(creator|community|youtuber|streamer|devforum|ugc|developer awards|innovation awards|contest|kreekcraft|flamingo|thinknoodles|itsfunneh|inquisitormaster|sharkblox|chizeled|deeterplays)/.test(lower)) return "Community";
  if (/(update|patch|codes|event|season|winter|halloween|easter|release|experience|simulator|dress to impress|blox fruits|adopt me|doors|fisch|dandy'?s world|blade ball)/.test(lower)) return "Games";
  return defaultCategory;
}

function isWithinSixMonths(isoDate) {
  const ts = new Date(isoDate).getTime();
  return Number.isNaN(ts) || ts >= Date.now() - SIX_MONTHS_MS;
}

async function fetchDevForumFeed(url, sourceLabel, defaultCategory) {
  const res = await fetch(url, { headers: { "User-Agent": BROWSER_UA, "Accept": "application/json" }, signal: AbortSignal.timeout(7000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const topics = (data.topic_list?.topics || []).filter((t) => !t.pinned_globally && t.title && !t.title.startsWith("About the ")).slice(0, 14);
  const items = topics.map((topic) => ({
    id: "roblox-" + topic.id, topicId: topic.id, title: topic.title, imageUrl: getRobloxImage(topic),
    category: defaultCategory, sourceType: "official", author: "Roblox",
    summary: stripTags(topic.excerpt || "Official Roblox announcement."),
    content: [stripTags(topic.excerpt || "Click below to read the official announcement on the Roblox Developer Forum.")],
    source: sourceLabel, sourceUrl: `https://devforum.roblox.com/t/${topic.slug}/${topic.id}`,
    publishedAt: topic.created_at || topic.bumped_at || new Date().toISOString(), views: topic.views || 0
  }));

  await Promise.allSettled(items.slice(0, 4).map(async (item) => {
    const r = await fetch(`https://devforum.roblox.com/t/${item.topicId}.json`, { headers: { "User-Agent": BROWSER_UA, "Accept": "application/json" }, signal: AbortSignal.timeout(4500) });
    if (!r.ok) return;
    const fullTopic = await r.json();
    if (!item.imageUrl) { const img = getRobloxImage(fullTopic); if (img) item.imageUrl = img; }
    const cooked = fullTopic.post_stream?.posts?.[0]?.cooked;
    if (cooked) {
      const paras = htmlToParagraphs(cooked);
      item.summary = pickBestSummary(paras, item.summary);
      if (paras.length) item.content = paras;
    }
  }));
  return items.filter((i) => isWithinSixMonths(i.publishedAt));
}

async function resolveYouTubeChannelId(db, handleOrId) {
  if (/^UC[\w-]{20,}$/.test(handleOrId)) return handleOrId;
  const cacheKey = `yt-cid-${handleOrId.toLowerCase()}`;
  const cached = await db.prepare("SELECT payload_json FROM news_cache WHERE cache_key = ?").bind(cacheKey).first();
  if (cached?.payload_json) return cached.payload_json;
  const res = await fetch(`https://www.youtube.com/${handleOrId}`, { headers: { "User-Agent": BROWSER_UA }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) return null;
  const html = await res.text();
  const match = html.match(/"externalId"\s*:\s*"(UC[\w-]{20,})"/) || html.match(/channel_id=(UC[\w-]{20,})/);
  if (!match) return null;
  await db.prepare(`INSERT INTO news_cache (cache_key, payload_json, fetched_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at`).bind(cacheKey, match[1], Date.now()).run();
  return match[1];
}

function isRobloxNewsVideo(title, descLines, isDedicatedNewsChannel = false) {
  const combined = `${title} ${descLines.join(" ").slice(0, 220)}`;
  if (GAMEPLAY_ONLY_REGEX.test(title) && !/\b(news|update|announcement)\b/i.test(title)) return false;
  return isDedicatedNewsChannel ? (ROBLOX_ENTITY_REGEX.test(combined) || NEWS_SIGNAL_REGEX.test(title)) : (ROBLOX_ENTITY_REGEX.test(combined) && NEWS_SIGNAL_REGEX.test(combined));
}

async function fetchYouTubeFeed(db, handleOrId, label, category, isDedicatedNewsChannel = false) {
  const channelId = await resolveYouTubeChannelId(db, handleOrId);
  if (!channelId) throw new Error(`Could not find channel for ${label}`);
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { "User-Agent": BROWSER_UA, "Accept": "application/xml, text/xml, */*" }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const entries = xml.match(/<entry>([\s\S]*?)<\/entry>/gi) || [];
  const items = [];
  for (const entry of entries.slice(0, 15)) {
    if (items.length >= 10) break;
    const getTag = (tag) => (entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")) || [])[1] || "";
    const videoId = stripTags(getTag("yt:videoId"));
    const title = stripTags(getTag("title"));
    const linkMatch = entry.match(/<link[^>]+href=["']([^"']+)["']/i);
    const link = linkMatch ? linkMatch[1] : (videoId ? `https://www.youtube.com/watch?v=${videoId}` : "");
    const publishedAt = stripTags(getTag("published")) || new Date().toISOString();
    const author = stripTags(getTag("name")) || label;
    const thumbMatch = entry.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i);
    const imageUrl = thumbMatch ? thumbMatch[1] : (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null);
    const descLines = decodeEntities(getTag("media:description")).split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 0 && !/^https?:\/\/\S+$/i.test(l)).slice(0, 8);
    if (!title || !link || link.includes("/shorts/") || !isWithinSixMonths(publishedAt)) continue;
    if (!isRobloxNewsVideo(title, descLines, isDedicatedNewsChannel)) continue;
    const summary = descLines[0] ? descLines[0].slice(0, 210) : `Roblox news report from ${author} on YouTube.`;
    items.push({
      id: `yt-${videoId || hashString(link)}`, title, imageUrl, category: classifyHeadline(title, category),
      sourceType: "youtube", author, summary,
      content: descLines.length ? [...descLines, `Watch the full video by ${author} on YouTube.`] : [`Roblox news video from ${author}.`],
      source: `${author} (YouTube)`, sourceUrl: link, publishedAt, views: 500
    });
  }
  return items;
}

async function fetchPressRss(query, fallbackRssUrl, defaultCategory, fallbackSource) {
  let xml = "", usedFallback = false;
  try {
    const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`, {
      headers: { "User-Agent": BROWSER_UA, "Accept": "application/rss+xml, text/xml, */*" }, signal: AbortSignal.timeout(6000)
    });
    if (res.ok) xml = await res.text(); else usedFallback = true;
  } catch { usedFallback = true; }

  if (usedFallback && fallbackRssUrl) {
    const fRes = await fetch(fallbackRssUrl, { headers: { "User-Agent": BROWSER_UA, "Accept": "application/rss+xml, text/xml, */*" }, signal: AbortSignal.timeout(6000) });
    if (!fRes.ok) throw new Error(`HTTP ${fRes.status}`);
    xml = await fRes.text();
  }
  if (!xml) throw new Error("Feed unavailable");

  const items = [];
  for (const block of (xml.match(/<item>([\s\S]*?)<\/item>/gi) || []).slice(0, 10)) {
    const getTag = (tag) => (block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")) || [])[1] || "";
    let title = stripTags(getTag("title"));
    const link = stripTags(getTag("link"));
    const pubDate = stripTags(getTag("pubDate"));
    const publisher = stripTags(getTag("source")) || fallbackSource;
    const rawDesc = getTag("description"), cleanDesc = stripTags(rawDesc);
    if (publisher && title.endsWith(` - ${publisher}`)) title = title.slice(0, -(` - ${publisher}`).length).trim();
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const publishedAt = pubDate ? new Date(pubDate).toISOString() : new Date().toISOString();
    if (!isWithinSixMonths(publishedAt)) continue;
    const imgMatch = decodeEntities(rawDesc).match(/<img[^>]+src=["']([^"']+)["']/i);
    const imageUrl = imgMatch && /^https:\/\//i.test(imgMatch[1]) ? imgMatch[1] : null;
    const isJustTitle = !cleanDesc || cleanDesc.length < 35 || cleanDesc.toLowerCase().includes(title.toLowerCase().slice(0, 24));
    const summaryText = isJustTitle ? `Independent Roblox reporting from ${publisher}.` : cleanDesc.slice(0, 200);
    items.push({
      id: `press-${hashString(link)}`, title, imageUrl, category: classifyHeadline(title, defaultCategory),
      sourceType: "reporting", author: publisher, summary: summaryText,
      content: [summaryText, `Published by ${publisher}. Click below to read the full report.`],
      source: publisher, sourceUrl: link, publishedAt, views: 400
    });
  }
  return items;
}

async function syncAllSourcesIntoD1(db, forceRefresh = false) {
  const metaRow = await db.prepare("SELECT payload_json, fetched_at FROM news_cache WHERE cache_key = ?").bind(META_CACHE_KEY).first();
  if (!forceRefresh && metaRow && Date.now() - metaRow.fetched_at < SYNC_INTERVAL_MS) {
    return JSON.parse(metaRow.payload_json);
  }

  const results = await Promise.allSettled([
    fetchDevForumFeed("https://devforum.roblox.com/c/updates/announcements/36.json", "Roblox Announcements", "Official"),
    fetchDevForumFeed("https://devforum.roblox.com/c/updates.json", "Roblox Platform Updates", "Official"),
    fetchDevForumFeed("https://devforum.roblox.com/c/resources.json", "DevForum Resources", "Community"),
    fetchDevForumFeed("https://devforum.roblox.com/c/bulletin-board/63.json", "Community Bulletin Board", "Community"),
    fetchYouTubeFeed(db, "@SharkBlox", "SharkBlox News (YT)", "Community", true),
    fetchYouTubeFeed(db, "@DeeterPlays", "DeeterPlays News (YT)", "Community", true),
    fetchYouTubeFeed(db, "UCNDM34DrGtb3SzJEG4fSXvg", "Chizeled (YT)", "Community", false),
    fetchYouTubeFeed(db, "UCxsk7hqE_CwZWGEJEkGanbA", "KreekCraft (YT)", "Community", false),
    fetchYouTubeFeed(db, "UChd1FPXykD4pust3ljzq6hQ", "Thinknoodles (YT)", "Community", false),
    fetchYouTubeFeed(db, "@flamingo", "Flamingo (YT)", "Community", false),
    fetchYouTubeFeed(db, "@ItsFunneh", "ItsFunneh (YT)", "Community", false),
    fetchPressRss("Roblox game updates codes", "https://www.vg247.com/feed/news", "Games", "VG247"),
    fetchPressRss("Roblox creator studio economy", "https://www.pocketgamer.biz/rss/", "Community", "PocketGamer.biz"),
    fetchPressRss("Roblox business partnership acquisition", "https://www.pocketgamer.biz/rss/", "Industry", "Industry Press")
  ]);

  const sourceConfig = [
    { name: "Official Announcements", type: "api" }, { name: "Platform Updates", type: "api" },
    { name: "Community Resources", type: "api" }, { name: "Community Bulletin Board", type: "api" },
    { name: "SharkBlox News (YT)", type: "yt" }, { name: "DeeterPlays News (YT)", type: "yt" },
    { name: "Chizeled (YT)", type: "yt_filter" }, { name: "KreekCraft (YT)", type: "yt_filter" },
    { name: "Thinknoodles (YT)", type: "yt_filter" }, { name: "Flamingo (YT)", type: "yt_filter" },
    { name: "ItsFunneh (YT)", type: "yt_filter" }, { name: "Roblox Games Press", type: "press" },
    { name: "Creator Press", type: "press" }, { name: "Industry Press", type: "press" }
  ];

  const sourcesStatus = [], toSave = [];
  results.forEach((r, idx) => {
    const cfg = sourceConfig[idx];
    if (r.status === "fulfilled") {
      const count = r.value.length;
      const status = count === 0 ? "idle" : "live";
      const detail = count === 0
        ? (cfg.type === "yt_filter" ? "Online (0 news: recent uploads are gameplay/roleplay)" : "Online (No new articles in cycle)")
        : `${count} active stories`;
      sourcesStatus.push({ name: cfg.name, ok: true, count, status, detail });
      for (const item of r.value) {
        if (!toSave.some((ex) => areTitlesDuplicate(ex.title, item.title))) toSave.push(item);
      }
    } else {
      sourcesStatus.push({ name: cfg.name, ok: false, count: 0, status: "offline", detail: `Offline (${r.reason?.message || "Failed"})` });
    }
  });

  if (toSave.length > 0) {
    await db.batch(toSave.map((item) =>
      db.prepare(`
        INSERT INTO news_articles (id, title, image_url, category, source_type, author, summary, content_json, source, source_url, published_at, views)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title, image_url = COALESCE(excluded.image_url, news_articles.image_url),
          summary = excluded.summary, content_json = excluded.content_json, views = MAX(news_articles.views, excluded.views)
      `).bind(item.id, item.title, item.imageUrl || null, item.category, item.sourceType, item.author, item.summary, JSON.stringify(item.content || []), item.source, item.sourceUrl || "", item.publishedAt, item.views || 0)
    ));
  }

  const cutoffIso = new Date(Date.now() - SIX_MONTHS_MS).toISOString();
  await db.batch([
    db.prepare("DELETE FROM news_articles WHERE published_at < ?").bind(cutoffIso),
    db.prepare("DELETE FROM stories WHERE publishedAt < ?").bind(cutoffIso),
    db.prepare("DELETE FROM comments WHERE createdAt < ?").bind(cutoffIso),
    db.prepare("DELETE FROM poll_votes WHERE created_at < ?").bind(cutoffIso)
  ]);

  const meta = { fetchedAt: Date.now(), sourcesStatus };
  await db.prepare(`INSERT INTO news_cache (cache_key, payload_json, fetched_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at`).bind(META_CACHE_KEY, JSON.stringify(meta), meta.fetchedAt).run();
  return meta;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

    try {
      await env.DB.batch([
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, author TEXT NOT NULL, summary TEXT NOT NULL, body TEXT NOT NULL, imageUrl TEXT, sourceUrl TEXT, status TEXT DEFAULT 'approved', moderation_reason TEXT, moderation_source TEXT, submitter_token TEXT, ip_hash TEXT, reviewed_at TEXT, reviewer_note TEXT, publishedAt TEXT NOT NULL)`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, articleId TEXT NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL, createdAt TEXT NOT NULL)`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS news_cache (cache_key TEXT PRIMARY KEY, payload_json TEXT NOT NULL, fetched_at INTEGER NOT NULL)`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS news_articles (id TEXT PRIMARY KEY, title TEXT NOT NULL, image_url TEXT, category TEXT NOT NULL, source_type TEXT NOT NULL, author TEXT NOT NULL, summary TEXT NOT NULL, content_json TEXT NOT NULL, source TEXT NOT NULL, source_url TEXT NOT NULL, published_at TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0)`),
        env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles(published_at DESC)`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS poll_votes (id TEXT PRIMARY KEY, poll_id TEXT NOT NULL, option_idx INTEGER NOT NULL, voter_hash TEXT NOT NULL, created_at TEXT NOT NULL)`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS article_reactions (article_id TEXT NOT NULL, reaction TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (article_id, reaction))`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL)`)
      ]);

      // Safe non-destructive migrations for existing stories table
      const alterCols = [
        "ALTER TABLE stories ADD COLUMN imageUrl TEXT",
        "ALTER TABLE stories ADD COLUMN sourceUrl TEXT",
        "ALTER TABLE stories ADD COLUMN status TEXT DEFAULT 'approved'",
        "ALTER TABLE stories ADD COLUMN moderation_reason TEXT",
        "ALTER TABLE stories ADD COLUMN moderation_source TEXT",
        "ALTER TABLE stories ADD COLUMN submitter_token TEXT",
        "ALTER TABLE stories ADD COLUMN ip_hash TEXT",
        "ALTER TABLE stories ADD COLUMN reviewed_at TEXT",
        "ALTER TABLE stories ADD COLUMN reviewer_note TEXT"
      ];
      for (const sql of alterCols) {
        try { await env.DB.prepare(sql).run(); } catch {}
      }

      if (path === "/robots.txt") {
        return new Response(`User-agent: *\nAllow: /\nSitemap: https://${url.host}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain" } });
      }

      if (path === "/sitemap.xml") {
        const rows = await env.DB.prepare("SELECT id, published_at FROM news_articles ORDER BY published_at DESC LIMIT 60").all();
        const urlsXml = (rows.results || []).map((r) => `<url><loc>https://${url.host}/#article/${encodeURIComponent(r.id)}</loc><lastmod>${r.published_at.slice(0, 10)}</lastmod><changefreq>daily</changefreq></url>`).join("");
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://${url.host}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>${urlsXml}</urlset>`, { headers: { "Content-Type": "application/xml" } });
      }

      if (path === "/api/games" && request.method === "GET") return reply({ games: CURATED_GAMES });

      if (path === "/api/briefing" && request.method === "GET") {
        const [offRow, gameRow, commRow] = await Promise.all([
          env.DB.prepare("SELECT * FROM news_articles WHERE category = 'Official' ORDER BY published_at DESC LIMIT 1").first(),
          env.DB.prepare("SELECT * FROM news_articles WHERE category = 'Games' ORDER BY published_at DESC LIMIT 1").first(),
          env.DB.prepare("SELECT * FROM news_articles WHERE category IN ('Community', 'Industry') ORDER BY published_at DESC LIMIT 1").first()
        ]);
        return reply({
          date: new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }),
          items: [offRow, gameRow, commRow].filter(Boolean)
        });
      }

      if (path === "/api/poll" && request.method === "GET") {
        const countsRes = await env.DB.prepare("SELECT option_idx, COUNT(*) as cnt FROM poll_votes WHERE poll_id = ? GROUP BY option_idx").bind(DEFAULT_POLL.id).all();
        const votesMap = {};
        let total = 0;
        for (const row of countsRes.results || []) { votesMap[row.option_idx] = Number(row.cnt || 0); total += Number(row.cnt || 0); }
        return reply({
          poll: {
            id: DEFAULT_POLL.id, question: DEFAULT_POLL.question,
            options: DEFAULT_POLL.options.map((opt, i) => ({ text: opt, votes: votesMap[i] || 0, pct: total > 0 ? Math.round(((votesMap[i] || 0) / total) * 100) : 0 })),
            totalVotes: total
          }
        });
      }

      if (path === "/api/poll/vote" && request.method === "POST") {
        const data = await request.json();
        const pollId = String(data.pollId || DEFAULT_POLL.id), optionIdx = Number(data.optionIdx), voterToken = String(data.voterToken || "").trim().slice(0, 64);
        if (Number.isNaN(optionIdx) || optionIdx < 0 || optionIdx >= DEFAULT_POLL.options.length) return reply({ error: "Invalid option." }, 400);
        const voterHash = hashString(`${voterToken}-${request.headers.get("cf-connecting-ip") || "0.0.0.0"}-${pollId}`);
        const existing = await env.DB.prepare("SELECT id FROM poll_votes WHERE poll_id = ? AND voter_hash = ?").bind(pollId, voterHash).first();
        if (existing) return reply({ error: "You have already voted in this poll!" }, 400);
        await env.DB.prepare("INSERT INTO poll_votes (id, poll_id, option_idx, voter_hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), pollId, optionIdx, voterHash, new Date().toISOString()).run();
        return reply({ success: true });
      }

      if (path === "/api/reactions" && request.method === "GET") {
        const rows = await env.DB.prepare("SELECT reaction, count FROM article_reactions WHERE article_id = ?").bind((url.searchParams.get("articleId") || "").trim()).all();
        const reactions = { hyped: 0, insightful: 0, agree: 0 };
        for (const r of rows.results || []) reactions[r.reaction] = Number(r.count || 0);
        return reply({ reactions });
      }

      if (path === "/api/reactions" && request.method === "POST") {
        const data = await request.json();
        const articleId = String(data.articleId || "").trim(), reaction = String(data.reaction || "").trim().toLowerCase();
        if (!["hyped", "insightful", "agree"].includes(reaction) || !articleId) return reply({ error: "Invalid reaction." }, 400);
        await env.DB.prepare(`INSERT INTO article_reactions (article_id, reaction, count) VALUES (?, ?, 1) ON CONFLICT(article_id, reaction) DO UPDATE SET count = count + 1`).bind(articleId, reaction).run();
        return reply({ success: true });
      }

      // PUBLIC NEWS FEED — STRICTLY APPROVED COMMUNITY STORIES ONLY
      if (path === "/api/news" && request.method === "GET") {
        const forceRefresh = url.searchParams.get("refresh") === "1";
        const meta = await syncAllSourcesIntoD1(env.DB, forceRefresh);
        const [archiveRes, storiesRes, countsRes] = await Promise.all([
          env.DB.prepare("SELECT * FROM news_articles ORDER BY published_at DESC LIMIT 200").all(),
          env.DB.prepare("SELECT id, title, category, author, summary, body, imageUrl, sourceUrl, publishedAt FROM stories WHERE status = 'approved' OR status IS NULL ORDER BY publishedAt DESC LIMIT 30").all(),
          env.DB.prepare("SELECT articleId, COUNT(*) AS cnt FROM comments GROUP BY articleId").all()
        ]);

        const commentCounts = {};
        for (const row of countsRes.results || []) commentCounts[row.articleId] = Number(row.cnt || 0);

        const archivedArticles = (archiveRes.results || []).map((r) => ({
          id: r.id, title: r.title, imageUrl: r.image_url || null, category: r.category, sourceType: r.source_type,
          author: r.author, summary: r.summary, content: JSON.parse(r.content_json || "[]"), source: r.source,
          sourceUrl: r.source_url, publishedAt: r.published_at, views: r.views || 0, isCommunity: false
        }));

        const communityArticles = (storiesRes.results || []).map((s) => ({
          id: s.id, title: s.title, category: ALLOWED_CATEGORIES.has(s.category) ? s.category : "Community",
          author: s.author, summary: s.summary, sourceType: "community", imageUrl: s.imageUrl || null,
          content: s.body.split(/\n+/).filter(Boolean), source: "BLOX DAILY Community",
          sourceUrl: s.sourceUrl || "", isCommunity: true, views: 0, publishedAt: s.publishedAt
        }));

        const articles = [...archivedArticles, ...communityArticles]
          .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
          .map((item) => ({ ...item, commentCount: commentCounts[item.id] ?? 0 }));

        return reply({
          articles,
          sourcesStatus: [...meta.sourcesStatus, { name: "BLOX DAILY Community", ok: true, count: communityArticles.length, status: "live", detail: `${communityArticles.length} approved community stories` }],
          fetchedAt: new Date(meta.fetchedAt).toISOString()
        });
      }

      // SINGLE PUBLIC ARTICLE — NEVER RETURN PENDING OR REJECTED STORIES
      if (path === "/api/article" && request.method === "GET") {
        const id = (url.searchParams.get("id") || "").trim();
        try { await env.DB.prepare("UPDATE news_articles SET views = views + 1 WHERE id = ?").bind(id).run(); } catch {}

        const archived = await env.DB.prepare("SELECT * FROM news_articles WHERE id = ?").bind(id).first();
        if (archived) {
          return reply({
            id: archived.id, title: archived.title, imageUrl: archived.image_url || null, category: archived.category,
            sourceType: archived.source_type, author: archived.author, summary: archived.summary,
            content: JSON.parse(archived.content_json || "[]"), source: archived.source, sourceUrl: archived.source_url,
            publishedAt: archived.published_at, isCommunity: false, views: (archived.views || 0) + 1
          });
        }

        const story = await env.DB.prepare("SELECT id, title, category, author, summary, body, imageUrl, sourceUrl, status, publishedAt FROM stories WHERE id = ?").bind(id).first();
        if (!story || (story.status && story.status !== "approved")) {
          return reply({ error: "Story not found or not publicly available." }, 404);
        }

        return reply({
          id: story.id, title: story.title, category: ALLOWED_CATEGORIES.has(story.category) ? story.category : "Community",
          sourceType: "community", author: story.author, summary: story.summary, imageUrl: story.imageUrl || null,
          content: story.body.split(/\n+/).filter(Boolean), source: "BLOX DAILY Community",
          sourceUrl: story.sourceUrl || "", isCommunity: true, views: 0, publishedAt: story.publishedAt
        });
      }

      if (path === "/api/comments" && request.method === "GET") {
        const result = await env.DB.prepare("SELECT * FROM comments WHERE articleId = ? ORDER BY createdAt DESC LIMIT 100").bind(url.searchParams.get("articleId")).all();
        return reply({ comments: result.results });
      }

      if (path === "/api/comments" && request.method === "POST") {
        const data = await request.json();
        const clientIp = request.headers.get("cf-connecting-ip") || "0.0.0.0";
        const rl = await checkRateLimit(env.DB, `comment-${hashString(clientIp)}`, 10, 15 * 60 * 1000);
        if (!rl.allowed) return reply({ error: "Rate limit exceeded. Please wait before posting more comments." }, 429);

        if (!data.articleId || !data.author || !data.text || data.author.length > 40 || data.text.length > 2000) {
          return reply({ error: "Invalid comment." }, 400);
        }
        if (containsBadContent(data.author, data.text)) {
          return reply({ error: "Blocked by safety filter. Please keep BLOX DAILY respectful." }, 400);
        }
        const comment = { id: crypto.randomUUID(), articleId: data.articleId, author: data.author.trim(), text: data.text.trim(), createdAt: new Date().toISOString() };
        await env.DB.prepare("INSERT INTO comments (id, articleId, author, text, createdAt) VALUES (?, ?, ?, ?, ?)").bind(comment.id, comment.articleId, comment.author, comment.text, comment.createdAt).run();
        return reply({ comment });
      }

      // COMMUNITY SUBMISSION WITH AI AUTOMODERATOR + RATE LIMIT + QUEUE
      if (path === "/api/submit" && request.method === "POST") {
        const data = await request.json();
        const clientIp = request.headers.get("cf-connecting-ip") || "0.0.0.0";
        const ipHash = hashString(clientIp);
        const submitterToken = String(data.submitterToken || "").trim().slice(0, 64) || ipHash;

        const rl = await checkRateLimit(env.DB, `submit-${ipHash}`, 5, 60 * 60 * 1000);
        if (!rl.allowed) {
          return reply({ error: "Submission rate limit reached (max 5 stories per hour). Please try again later." }, 429);
        }

        const title = String(data.title || "").trim();
        const author = String(data.author || "").trim();
        const summary = String(data.summary || "").trim();
        const body = String(data.body || "").trim();
        const rawSourceUrl = String(data.sourceUrl || "").trim();
        const rawImageUrl = String(data.imageUrl || "").trim();

        if (title.length < 8 || title.length > 140 || author.length < 2 || author.length > 40 ||
            summary.length < 15 || summary.length > 280 || body.length < 30 || body.length > 5000) {
          return reply({ error: "Please fill in all fields properly (headline 8+ chars, summary 15+ chars, body 30+ chars)." }, 400);
        }

        const category = ALLOWED_CATEGORIES.has(data.category) ? data.category : "Community";
        const srcValidation = validateHttpUrl(rawSourceUrl, false);
        const imgValidation = validateHttpUrl(rawImageUrl, true);
        const safeSourceUrl = srcValidation.valid ? srcValidation.url : null;
        const safeImageUrl = imgValidation.valid ? imgValidation.url : null;

        const modResult = await runAutoModerator(env.DB, env, {
          title, author, category, summary, body,
          sourceUrl: safeSourceUrl, rawSourceUrl, rawImageUrl
        });

        const id = `sub-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
        const publishedAt = new Date().toISOString();

        await env.DB.prepare(`
          INSERT INTO stories (
            id, title, category, author, summary, body, imageUrl, sourceUrl,
            status, moderation_reason, moderation_source, submitter_token, ip_hash, reviewed_at, publishedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          id, title, category, author, summary, body, safeImageUrl, safeSourceUrl,
          modResult.status, modResult.reason, modResult.source, submitterToken, ipHash, publishedAt, publishedAt
        ).run();

        return reply({
          story: {
            id, title, category, author, summary, body, imageUrl: safeImageUrl, sourceUrl: safeSourceUrl,
            status: modResult.status, moderation_reason: modResult.reason, moderation_source: modResult.source, publishedAt
          }
        }, 201);
      }

      // SUBMITTER STATUS TRACKER (ONLY THEIR OWN STORIES, NO IP/PRIVATE INFO)
      if (path === "/api/my-submissions" && request.method === "GET") {
        const token = (url.searchParams.get("token") || "").trim().slice(0, 64);
        if (!token) return reply({ submissions: [] });
        const rows = await env.DB.prepare(`
          SELECT id, title, category, author, summary, body, imageUrl, sourceUrl, status, moderation_reason, moderation_source, reviewer_note, publishedAt
          FROM stories WHERE submitter_token = ? ORDER BY publishedAt DESC LIMIT 25
        `).bind(token).all();
        return reply({ submissions: rows.results || [] });
      }

      // EDIT & RESUBMIT REJECTED OR PENDING SUBMISSION
      if (path === "/api/resubmit" && request.method === "POST") {
        const data = await request.json();
        const clientIp = request.headers.get("cf-connecting-ip") || "0.0.0.0";
        const ipHash = hashString(clientIp);
        const submitterToken = String(data.submitterToken || "").trim().slice(0, 64);
        const id = String(data.id || "").trim();

        const rl = await checkRateLimit(env.DB, `submit-${ipHash}`, 5, 60 * 60 * 1000);
        if (!rl.allowed) return reply({ error: "Rate limit reached. Please wait before resubmitting." }, 429);

        const existing = await env.DB.prepare("SELECT id, submitter_token, status FROM stories WHERE id = ?").bind(id).first();
        if (!existing || !submitterToken || existing.submitter_token !== submitterToken) {
          return reply({ error: "Submission not found or permission denied." }, 403);
        }
        if (existing.status === "approved") {
          return reply({ error: "Approved stories cannot be edited via resubmit." }, 400);
        }

        const title = String(data.title || "").trim();
        const author = String(data.author || "").trim();
        const summary = String(data.summary || "").trim();
        const body = String(data.body || "").trim();
        const rawSourceUrl = String(data.sourceUrl || "").trim();
        const rawImageUrl = String(data.imageUrl || "").trim();

        if (title.length < 8 || title.length > 140 || author.length < 2 || author.length > 40 ||
            summary.length < 15 || summary.length > 280 || body.length < 30 || body.length > 5000) {
          return reply({ error: "Please check field lengths before resubmitting." }, 400);
        }

        const category = ALLOWED_CATEGORIES.has(data.category) ? data.category : "Community";
        const srcValidation = validateHttpUrl(rawSourceUrl, false);
        const imgValidation = validateHttpUrl(rawImageUrl, true);
        const safeSourceUrl = srcValidation.valid ? srcValidation.url : null;
        const safeImageUrl = imgValidation.valid ? imgValidation.url : null;

        const modResult = await runAutoModerator(env.DB, env, {
          title, author, category, summary, body, sourceUrl: safeSourceUrl, rawSourceUrl, rawImageUrl
        }, id);

        const nowIso = new Date().toISOString();
        await env.DB.prepare(`
          UPDATE stories SET
            title = ?, category = ?, author = ?, summary = ?, body = ?, imageUrl = ?, sourceUrl = ?,
            status = ?, moderation_reason = ?, moderation_source = ?, reviewer_note = NULL, reviewed_at = ?, publishedAt = ?
          WHERE id = ?
        `).bind(
          title, category, author, summary, body, safeImageUrl, safeSourceUrl,
          modResult.status, modResult.reason, modResult.source, nowIso, nowIso, id
        ).run();

        return reply({
          story: {
            id, title, category, author, summary, body, imageUrl: safeImageUrl, sourceUrl: safeSourceUrl,
            status: modResult.status, moderation_reason: modResult.reason, moderation_source: modResult.source, publishedAt: nowIso
          }
        });
      }

      // ADMIN AUTHENTICATION (SERVER-SIDE ONLY VIA ENV.ADMIN_KEY SECRET)
      if (path === "/api/admin/login" && request.method === "POST") {
        if (!env.ADMIN_KEY) {
          return reply({ error: "Admin dashboard is locked: add ADMIN_KEY in Cloudflare Worker -> Settings -> Variables and Secrets." }, 503);
        }
        const clientIp = request.headers.get("cf-connecting-ip") || "0.0.0.0";
        const rl = await checkRateLimit(env.DB, `admin-login-${hashString(clientIp)}`, 5, 15 * 60 * 1000);
        if (!rl.allowed) return reply({ error: "Too many login attempts. Try again in 15 minutes." }, 429);

        const data = await request.json();
        if (!constantTimeEqual(String(data.password || ""), env.ADMIN_KEY)) {
          return reply({ error: "Invalid administrator password." }, 401);
        }

        const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
        const token = await signAdminCookie(env.ADMIN_KEY, expiresAt);
        return reply({ authenticated: true }, 200, {
          "Set-Cookie": `blox_admin=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200`
        });
      }

      if (path === "/api/admin/logout" && request.method === "POST") {
        return reply({ authenticated: false }, 200, {
          "Set-Cookie": "blox_admin=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0"
        });
      }

      if (path === "/api/admin/session" && request.method === "GET") {
        const isAdmin = await verifyAdminCookie(request, env);
        return reply({ authenticated: isAdmin, configured: Boolean(env.ADMIN_KEY) });
      }

      // ADMIN DASHBOARD: LIST SUBMISSIONS
      if (path === "/api/admin/submissions" && request.method === "GET") {
        if (!(await verifyAdminCookie(request, env))) {
          return reply({ error: "Unauthorized. Administrator access required." }, 401);
        }
        const rows = await env.DB.prepare(`
          SELECT id, title, category, author, summary, body, imageUrl, sourceUrl,
                 COALESCE(status, 'approved') AS status, moderation_reason, moderation_source,
                 reviewer_note, reviewed_at, publishedAt
          FROM stories ORDER BY publishedAt DESC LIMIT 120
        `).all();
        return reply({ submissions: rows.results || [] });
      }

      // ADMIN MODERATION ACTION (APPROVE / REJECT / REQUEST CHANGES)
      if (path === "/api/admin/moderate" && request.method === "POST") {
        if (!(await verifyAdminCookie(request, env))) {
          return reply({ error: "Unauthorized. Administrator access required." }, 401);
        }
        const data = await request.json();
        const id = String(data.id || "").trim();
        const action = String(data.action || "").trim().toLowerCase();
        const note = String(data.note || "").trim().slice(0, 280);
        const actorToken = String(data.submitterToken || "").trim().slice(0, 64);

        if (!["approve", "reject", "pending"].includes(action) || !id) {
          return reply({ error: "Invalid moderation action." }, 400);
        }

        const story = await env.DB.prepare("SELECT id, submitter_token FROM stories WHERE id = ?").bind(id).first();
        if (!story) return reply({ error: "Submission not found." }, 404);

        // Prevent users/admins from approving their own submission
        if (action === "approve" && actorToken && story.submitter_token && actorToken === story.submitter_token) {
          return reply({ error: "Self-approval blocked: you cannot approve a story submitted from your own session." }, 403);
        }

        const newStatus = action === "approve" ? "approved" : (action === "reject" ? "rejected" : "pending");
        const reason = note || (newStatus === "approved"
          ? "Approved by administrator."
          : (newStatus === "rejected" ? "Rejected by administrator." : "Returned to pending review by administrator."));

        await env.DB.prepare(`
          UPDATE stories SET status = ?, moderation_reason = ?, moderation_source = 'admin', reviewer_note = ?, reviewed_at = ?
          WHERE id = ?
        `).bind(newStatus, reason, note || null, new Date().toISOString(), id).run();

        return reply({ success: true, status: newStatus, reason });
      }

      if (path.startsWith("/api/")) return reply({ error: "Not found" }, 404);
      return env.ASSETS.fetch(request);
    } catch (error) {
      return reply({ error: "Backend error: " + error.message }, 500);
    }
  }
};
