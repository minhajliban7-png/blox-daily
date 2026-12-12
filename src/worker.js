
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

        const articles = result.results.map(s => ({
          ...s,
          content: [s.body],
          source: "BLOX DAILY Community",
          isCommunity: true,
          views: 0,
          commentCount: 0
        }));

        return reply({
          articles,
          sourcesStatus: [{
            name: "Community stories",
            ok: true,
            count: articles.length
          }],
          fetchedAt: new Date().toISOString()
        });
      }

      if (path === "/api/article" && request.method === "GET") {
        const story = await env.DB.prepare(
          "SELECT * FROM stories WHERE id = ?"
        ).bind(url.searchParams.get("id")).first();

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

