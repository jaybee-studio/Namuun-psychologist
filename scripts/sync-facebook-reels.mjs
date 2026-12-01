// Sync recent video/Reel posts from a Facebook Page into the static site's reels.json.
// Required environment variables: FB_PAGE_ID, FB_PAGE_ACCESS_TOKEN.
// The token is provided only by GitHub Actions Secrets; never commit it.
import { writeFile } from "node:fs/promises";

const pageId = process.env.FB_PAGE_ID;
const token = process.env.FB_PAGE_ACCESS_TOKEN;
const version = process.env.FB_GRAPH_VERSION || "v27.0";
if (!pageId || !token) throw new Error("Missing FB_PAGE_ID or FB_PAGE_ACCESS_TOKEN.");

const fields = "id,message,created_time,permalink_url,attachments{media_type,media}";
const endpoint = new URL(`https://graph.facebook.com/${version}/${pageId}/feed`);
endpoint.searchParams.set("fields", fields);
endpoint.searchParams.set("limit", "100");
endpoint.searchParams.set("access_token", token);

const response = await fetch(endpoint);
const body = await response.json();
if (!response.ok) {
  const message = body?.error?.message || response.statusText;
  throw new Error(`Meta Graph API error (${response.status}): ${message}`);
}

const posts = (body.data || [])
  .filter(post => post.permalink_url && /\\/reel\\//i.test(new URL(post.permalink_url).pathname) && (post.attachments?.data || []).some(a => a.media_type === "video"))
  .map(post => {
    const media = (post.attachments?.data || []).find(a => a.media_type === "video")?.media;
    return {
      id: post.id,
      title: (post.message || "").split("\n")[0].slice(0, 100) || "Сэтгэл зүйн зөвлөгөө",
      description: (post.message || "").slice(0, 500),
      url: post.permalink_url,
      thumbnail: media?.image?.src || "",
      created_at: post.created_time || ""
    };
  })
  .sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  .slice(0, 30);

const output = { updated_at: new Date().toISOString(), reels: posts };
await writeFile("reels.json", JSON.stringify(output, null, 2) + "\n");
console.log(`Saved ${posts.length} Facebook video/Reel posts.`);
