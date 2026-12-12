const corsHeaders = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const CACHE_TTL_MS = 15 * 60 * 1000;

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders
  });
}

function decodeEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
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

async function fetchEnrichedRobloxNews(db) {
  const cached = await db
    .prepare("SELECT payload_json, fetched_at FROM news_cache WHERE cache_key = ?")
    .bind("roblox-v2")
    .first();

  if (cached && Date.now() - cached.fetched_at < CACHE_TTL_MS) {
    return { articles: JSON.parse(cached.payload_json), ok: true };
  }

  const response = await fetch(
    "https://devforum.roblox.com/c/updates/announcements/36.json",
    {
      headers: { "User-Agent": "BloxDailyBot/2.0", "Accept": "application/json" },
      signal: AbortSignal.timeout(7000)
    }
  );
  if (!response.ok) throw new Error("Roblox feed unavailable");

  const data = await response.json();
  const baseTopics = (data.topic_list?.topics || [])
    .filter((t) => t.title && !t.title.startsWith("About the "))
    .slice(0, 14);

  const articles = baseTopics.map((topic) => ({
    id: "roblox-" + topic.id,
    topicId: topic.id,
    title: topic.title,
    imageUrl: getRobloxImage(topic),
    category: "Updates",
    author: "Roblox",
    summary: decodeEntities(topic.excerpt || "Official Roblox announcement.").replace(/<[^>]+>/g, ""),
    content: [decodeEntities(topic.excerpt || "Click to read the full announcement.")],
    source: "Roblox Developer Forum",
    sourceUrl: `https://devforum.roblox.com/t/${topic.slug}/${topic.id}`,
    publishedAt: topic.created_at,
    views: topic.views || 0,
    commentCount: Math.max(0, (topic.posts_count || 1) - 1),
    isCommunity: false
  }));

  // Fetch inside the top 10 announcements that don't have an image yet
  const needImages = articles.filter((a) => !a.imageUrl).slice(0, 10);
  await Promise.allSettled(
    needImages.map(async (item) => {
      const r = await fetch(`https://devforum.roblox.com/t/${item.topicId}.json`, {
        headers: { "User-Agent": "BloxDailyBot/2.0", "Accept": "application/json" },
        signal: AbortSignal.timeout(5000)
      });
      if (!r.ok) return;
      const fullTopic = await r.json();
      const img = getRobloxImage(fullTopic);
      if (img) item.imageUrl = img;
      const cooked = fullTopic.post_stream?.posts?.[0]?.cooked;
      if (cooked) {
        const paras = htmlToParagraphs(cooked);
        if (paras[0]) item.summary = paras[0].slice(0, 220);
      }
    })
  );

  await db
    .prepare(`
      INSERT INTO news_cache (cache_key, payload_json, fetched_at)
      VALUES (?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        fetched_at = excluded.fetched_at
    `)
    .bind("roblox-v2", JSON.stringify(articles), Date.now())
    .run();

  return { articles, ok: true };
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

      if (path === "/api/news" && request.method === "GET") {
        const result = await env.DB.prepare(
          "SELECT * FROM stories ORDER BY publishedAt DESC"
        ).all();

        const communityArticles = result.results.map((s) => ({
          ...s,
          content: [s.body],
          source: "BLOX DAILY Community",
          isCommunity: true,
          views: 0,
          commentCount: 0
        }));

        let robloxArticles = [];
        let robloxOk = false;

        try {
          const feed = await fetchEnrichedRobloxNews(env.DB);
          robloxArticles = feed.articles;
          robloxOk = feed.ok;
        } catch {
          robloxOk = false;
        }

        const articles = [...robloxArticles, ...communityArticles];
        articles.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

        return reply({
          articles,
          sourcesStatus: [
            { name: "Roblox Announcements", ok: robloxOk, count: robloxArticles.length },
            { name: "Community stories", ok: true, count: communityArticles.length }
          ],
          fetchedAt: new Date().toISOString()
        });
      }

      if (path === "/api/article" && request.method === "GET") {
        const id = url.searchParams.get("id");

        if (id?.startsWith("roblox-")) {
          const topicId = id.replace("roblox-", "");
          const response = await fetch(
            `https://devforum.roblox.com/t/${topicId}.json`,
            { headers: { "User-Agent": "BloxDailyBot/2.0", "Accept": "application/json" } }
          );

          if (!response.ok) {
            return reply({ error: "Article unavailable" }, 404);
          }

          const topic = await response.json();
          const firstPost = topic.post_stream?.posts?.[0];
          const paragraphs = htmlToParagraphs(firstPost?.cooked || "");

          return reply({
            id,
            title: topic.title,
            imageUrl: getRobloxImage(topic),
            category: "Updates",
            author: firstPost?.username || "Roblox",
            summary: paragraphs[0] || "Official Roblox announcement.",
            content: paragraphs.length
              ? paragraphs
              : ["Open the original announcement below to view the full post on Roblox DevForum."],
            source: "Roblox Developer Forum",
            sourceUrl: `https://devforum.roblox.com/t/${topic.slug || "topic"}/${topicId}`,
            publishedAt: topic.created_at,
            isCommunity: false,
            views: topic.views || 0
          });
        }

        const story = await env.DB.prepare(
          "SELECT * FROM stories WHERE id = ?"
        ).bind(id).first();

        if (!story) return reply({ error: "Story not found" }, 404);

        return reply({
          ...story,
          content: story.body.split(/\n+/).filter(Boolean),
          source: "BLOX DAILY Community",
          isCommunity: true,
          views: 0
        });
      }

      if (path === "/api/comments" && request.method === "GET") {
        const result = await env.DB.prepare(
          "SELECT * FROM comments WHERE articleId = ? ORDER BY createdAt DESC"
        ).bind(url.searchParams.get("articleId")).all();

        return reply({ comments: result.results });
      }

      if (path === "/api/comments" && request.method === "POST") {
        const data = await request.json();

        if (!data.articleId || !data.author || !data.text ||
            data.author.length > 40 || data.text.length > 2000) {
          return reply({ error: "Invalid comment" }, 400);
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
          return reply({ error: "Invalid story" }, 400);
        }

        const story = {
          id: crypto.randomUUID(),
          title: data.title.trim(),
          category: ["AI", "STUDIO", "GAMES", "PLATFORM"].includes(data.category)
            ? data.category : "GAMES",
          author: data.author.trim(),
          summary: data.summary.trim(),
          body: data.body.trim(),
          publishedAt: new Date().toISOString()
        };

        await env.DB.prepare(
          "INSERT INTO stories (id, title, category, author, summary, body, publishedAt) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).bind(story.id, story.title, story.category, story.author, story.summary, story.body, story.publishedAt).run();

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
