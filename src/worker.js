
const corsHeaders = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS stories (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          author TEXT NOT NULL,
          summary TEXT NOT NULL,
          body TEXT NOT NULL,
          publishedAt TEXT NOT NULL
        )
      `).run();

      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS comments (
          id TEXT PRIMARY KEY,
          articleId TEXT NOT NULL,
          author TEXT NOT NULL,
          text TEXT NOT NULL,
          createdAt TEXT NOT NULL
        )
      `).run();
if (path === "/api/news" && request.method === "GET") {
  const result = await env.DB.prepare(
    "SELECT * FROM stories ORDER BY publishedAt DESC"
  ).all();

  const communityArticles = result.results.map(s => ({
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
    const response = await fetch(
      "https://devforum.roblox.com/c/updates/announcements/36.json"
    );

    if (!response.ok) throw new Error("Roblox feed unavailable");

    const data = await response.json();

    robloxArticles = (data.topic_list?.topics || []).map(topic => ({
      id: "roblox-" + topic.id,
      title: topic.title,
      category: "Updates",
      author: "Roblox",
      summary: topic.excerpt || "Official Roblox announcement.",
      content: [topic.excerpt || "Read the original announcement."],
      source: "Roblox Developer Forum",
      sourceUrl: `https://devforum.roblox.com/t/${topic.slug}/${topic.id}`,
      publishedAt: topic.created_at,
      views: topic.views || 0,
      commentCount: Math.max(0, (topic.posts_count || 1) - 1),
      isCommunity: false
    }));

    robloxOk = true;
  } catch (error) {
    robloxOk = false;
  }

  const articles = [...robloxArticles, ...communityArticles];

  articles.sort((a, b) =>
    new Date(b.publishedAt) - new Date(a.publishedAt)
  );

  return reply({
    articles,
    sourcesStatus: [
      {
        name: "Roblox Announcements",
        ok: robloxOk,
        count: robloxArticles.length
      },
      {
        name: "Community stories",
        ok: true,
        count: communityArticles.length
      }
    ],
    fetchedAt: new Date().toISOString()
  });
}

    if (path === "/api/article" && request.method === "GET") {
  const id = url.searchParams.get("id");

  if (id?.startsWith("roblox-")) {
    const topicId = id.replace("roblox-", "");
    const response = await fetch(
      `https://devforum.roblox.com/t/${topicId}.json`
    );

    if (!response.ok) {
      return reply({ error: "Article unavailable" }, 404);
    }

    const topic = await response.json();

    return reply({
      id,
      title: topic.title,
       imageUrl: getRobloxImage(topic),
      category: "Updates",
      author: "Roblox",
      summary: topic.excerpt || "",
      content: [topic.excerpt || "Read the original announcement."],
      source: "Roblox Developer Forum",
      sourceUrl: `https://devforum.roblox.com/t/${topicId}`,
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
    content: [story.body],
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

