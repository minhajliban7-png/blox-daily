const corsHeaders = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_KEY = "roblox-platform-v5";
const ALLOWED_CATEGORIES = new Set(["Official", "Games", "Community", "Industry"]);

const BLOCKED_WORDS = [
  "fuck", "fucking", "fucker", "shit", "bitch", "asshole", "bastard",
  "dick", "cock", "pussy", "cunt", "whore", "slut", "fag", "faggot",
  "nigger", "nigga", "retard", "kys", "kill yourself", "suicide",
  "porn", "hentai", "nsfw", "nude", "nudes", "sex", "rape"
];

const BLOCKED_PHRASES = [
  "free robux",
  "robux generator",
  "discord.gg/",
  "t.me/",
  "bit.ly/"
];

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders
  });
}

function normalizeForFilter(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/@/g, "a")
    .replace(/\$/g, "s");
}

function containsBadContent(...fields) {
  const combined = fields.filter(Boolean).join(" ");
  const lower = combined.toLowerCase();
  const normalized = normalizeForFilter(combined);

  for (const phrase of BLOCKED_PHRASES) {
    if (lower.includes(phrase)) return true;
  }

  for (const word of BLOCKED_WORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(lower) || regex.test(normalized)) return true;
  }

  if (/(.)\1{9,}/.test(combined)) return true;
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
  return (good || paragraphs[0] || fallback || "Read the full story.").slice(0, 220);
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
  if (/(earnings|stock|rblx|acquisition|acquires|partnership|partner|revenue|investor|ceo|ipo|valuation|studio raises|business|brand integration)/.test(lower)) {
    return "Industry";
  }
  if (/(creator|community|youtuber|streamer|devforum|ugc|developer awards|innovation awards|contest)/.test(lower)) {
    return "Community";
  }
  if (/(update|patch|codes|event|season|winter|halloween|easter|release|experience|simulator|dress to impress|blox fruits|adopt me)/.test(lower)) {
    return "Games";
  }
  return defaultCategory;
}

async function fetchDevForumFeed(url, sourceLabel, defaultCategory) {
  const res = await fetch(url, {
    headers: { "User-Agent": "BloxDailyBot/3.0", "Accept": "application/json" },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`DevForum HTTP ${res.status}`);
  const data = await res.json();

  const topics = (data.topic_list?.topics || [])
    .filter((t) => !t.pinned_globally && t.title && !t.title.startsWith("About the "))
    .slice(0, 10);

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
    views: topic.views || 0,
    commentCount: Math.max(0, (topic.posts_count || 1) - 1),
    isCommunity: false
  }));

  await Promise.allSettled(
    items.slice(0, 6).map(async (item) => {
      const r = await fetch(`https://devforum.roblox.com/t/${item.topicId}.json`, {
        headers: { "User-Agent": "BloxDailyBot/3.0", "Accept": "application/json" },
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
        item.summary = pickBestSummary(htmlToParagraphs(cooked), item.summary);
      }
    })
  );

  return items;
}

async function fetchGoogleNewsRss(query, defaultCategory, fallbackSource) {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetch(rssUrl, {
    headers: { "User-Agent": "BloxDailyBot/3.0" },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) throw new Error(`RSS HTTP ${res.status}`);
  const xml = await res.text();

  const items = [];
  const blocks = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];

  for (const block of blocks.slice(0, 8)) {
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
        `Published by ${publisher}. Click "Open Original Source" below to view the full article on ${publisher}'s website.`
      ],
      source: publisher,
      sourceUrl: link,
      publishedAt: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
      views: 400,
      commentCount: 0,
      isCommunity: false
    });
  }

  return items;
}

async function getAllExternalNews(db, forceRefresh = false) {
  const cached = await db
    .prepare("SELECT payload_json, fetched_at FROM news_cache WHERE cache_key = ?")
    .bind(CACHE_KEY)
    .first();

  if (!forceRefresh && cached && Date.now() - cached.fetched_at < CACHE_TTL_MS) {
    return JSON.parse(cached.payload_json);
  }

  const results = await Promise.allSettled([
    fetchDevForumFeed("https://devforum.roblox.com/c/updates/announcements/36.json", "Roblox Announcements", "Official"),
    fetchDevForumFeed("https://devforum.roblox.com/c/updates.json", "Roblox Platform Updates", "Official"),
    fetchGoogleNewsRss("Roblox game update OR event OR release when:14d", "Games", "Gaming Press"),
    fetchGoogleNewsRss("Roblox studio OR creators OR partnership OR business when:21d", "Industry", "Industry Press")
  ]);

  const sourceNames = [
    "Official Announcements",
    "Platform Updates",
    "Roblox Games Press",
    "Creator & Industry Press"
  ];

  const seenIds = new Set();
  const seenTitles = new Set();
  const merged = [];
  const sourcesStatus = [];

  results.forEach((r, idx) => {
    if (r.status === "fulfilled") {
      sourcesStatus.push({ name: sourceNames[idx], ok: true, count: r.value.length });
      for (const item of r.value) {
        const norm = item.title.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!seenIds.has(item.id) && !seenTitles.has(norm)) {
          seenIds.add(item.id);
          seenTitles.add(norm);
          merged.push(item);
        }
      }
    } else {
      sourcesStatus.push({ name: sourceNames[idx], ok: false, count: 0 });
    }
  });

  if (merged.length === 0 && cached) {
    return JSON.parse(cached.payload_json);
  }

  merged.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

  const payload = {
    fetchedAt: Date.now(),
    sourcesStatus,
    articles: merged.slice(0, 36)
  };

  await db
    .prepare(`
      INSERT INTO news_cache (cache_key, payload_json, fetched_at)
      VALUES (?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        fetched_at = excluded.fetched_at
    `)
    .bind(CACHE_KEY, JSON.stringify(payload), payload.fetchedAt)
    .run();

  return payload;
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
        `)
      ]);

      try {
        await env.DB.prepare("ALTER TABLE stories ADD COLUMN imageUrl TEXT").run();
      } catch {}

      if (path === "/api/news" && request.method === "GET") {
        const forceRefresh = url.searchParams.get("refresh") === "1";

        const [externalData, storiesRes, countsRes] = await Promise.all([
          getAllExternalNews(env.DB, forceRefresh),
          env.DB.prepare("SELECT * FROM stories ORDER BY publishedAt DESC LIMIT 30").all(),
          env.DB.prepare("SELECT articleId, COUNT(*) AS cnt FROM comments GROUP BY articleId").all()
        ]);

        const commentCounts = {};
        for (const row of countsRes.results || []) {
          commentCounts[row.articleId] = Number(row.cnt || 0);
        }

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

        const articles = [...externalData.articles, ...communityArticles]
          .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
          .map((item) => ({
            ...item,
            commentCount: commentCounts[item.id] ?? item.commentCount ?? 0
          }));

        return reply({
          articles,
          sourcesStatus: [
            ...externalData.sourcesStatus,
            { name: "BLOX DAILY Community", ok: true, count: communityArticles.length }
          ],
          fetchedAt: new Date(externalData.fetchedAt).toISOString()
        });
      }

      if (path === "/api/article" && request.method === "GET") {
        const id = (url.searchParams.get("id") || "").trim();

        if (id.startsWith("roblox-")) {
          const topicId = id.replace("roblox-", "");
          if (!/^\d+$/.test(topicId)) return reply({ error: "Invalid ID" }, 400);

          const response = await fetch(`https://devforum.roblox.com/t/${topicId}.json`, {
            headers: { "User-Agent": "BloxDailyBot/3.0", "Accept": "application/json" }
          });
          if (!response.ok) return reply({ error: "Article unavailable" }, 404);

          const topic = await response.json();
          const firstPost = topic.post_stream?.posts?.[0];
          const paragraphs = htmlToParagraphs(firstPost?.cooked || "");

          return reply({
            id,
            title: topic.title,
            imageUrl: getRobloxImage(topic),
            category: "Official",
            sourceType: "official",
            author: firstPost?.username || "Roblox",
            summary: pickBestSummary(paragraphs, "Official Roblox announcement."),
            content: paragraphs.length
              ? paragraphs
              : ["Open the original announcement below to view the full post on the Roblox Developer Forum."],
            source: "Roblox Developer Forum",
            sourceUrl: `https://devforum.roblox.com/t/${topic.slug || "topic"}/${topicId}`,
            publishedAt: topic.created_at,
            isCommunity: false,
            views: topic.views || 0
          });
        }

        if (id.startsWith("press-")) {
          const cached = await env.DB
            .prepare("SELECT payload_json FROM news_cache WHERE cache_key = ?")
            .bind(CACHE_KEY)
            .first();
          const found = cached ? JSON.parse(cached.payload_json).articles?.find((a) => a.id === id) : null;
          if (!found) return reply({ error: "Article not found" }, 404);
          return reply(found);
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
            error: "Blocked by safety filter. Please keep BLOX DAILY respectful and free of spam."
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

      if (path === "/api/submit" && request.method === "POST") {
        const data = await request.json();

        if (!data.title || !data.author || !data.summary || !data.body ||
            data.title.length > 140 || data.author.length > 40 ||
            data.summary.length > 280 || data.body.length > 5000) {
          return reply({ error: "Invalid story." }, 400);
        }

        if (containsBadContent(data.title, data.author, data.summary, data.body)) {
          return reply({
            error: "Blocked by safety filter. Please remove inappropriate words or spam links."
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
