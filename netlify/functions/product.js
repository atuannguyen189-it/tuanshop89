// Máy chủ trung gian: lấy tên + ảnh sản phẩm từ link Shopee/TikTok.
// Gọi: ?url=<link sản phẩm>  -> trả JSON { title, image }
//      ?img=<link ảnh>       -> trả chính ảnh đó (để trình duyệt tải được)

const UA = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36",
  "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8"
};
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };
const ALLOWED_IMG_HOST = /(shopee|susercontent|tiktok|tiktokcdn|byteimg|ibyteimg|ttwstatic)/i;

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function meta(html, name) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i"));
  if (a) return decode(a[1]);
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i"));
  return b ? decode(b[1]) : "";
}

exports.handler = async (event) => {
  const q = event.queryStringParameters || {};
  try {
    // Tải ảnh
    if (q.img) {
      const u = new URL(q.img);
      if (u.protocol !== "https:" || !ALLOWED_IMG_HOST.test(u.hostname)) {
        return { statusCode: 400, headers: CORS, body: "Ảnh không hợp lệ" };
      }
      const r = await fetch(u.href, { headers: UA });
      if (!r.ok) return { statusCode: 502, headers: CORS, body: "Không tải được ảnh" };
      const buf = Buffer.from(await r.arrayBuffer());
      return {
        statusCode: 200,
        headers: { ...CORS, "Content-Type": r.headers.get("content-type") || "image/jpeg" },
        body: buf.toString("base64"),
        isBase64Encoded: true
      };
    }

    // Lấy thông tin sản phẩm
    if (!q.url) return json(400, { error: "Thiếu link sản phẩm" });
    const r = await fetch(q.url, { headers: UA, redirect: "follow" });
    const html = await r.text();
    const image = meta(html, "og:image") || meta(html, "twitter:image");
    const title = meta(html, "og:title") || ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "");
    if (!image) return json(404, { error: "Không lấy được ảnh từ link này. Vui lòng tải ảnh thủ công." });
    return json(200, { title: decode(title), image });
  } catch (e) {
    return json(500, { error: "Lỗi máy chủ: " + e.message });
  }
};

function json(code, obj) {
  return { statusCode: code, headers: { ...CORS, "Content-Type": "application/json" }, body: JSON.stringify(obj) };
}
