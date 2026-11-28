// Máy chủ trung gian: lấy tên + ảnh sản phẩm Shopee/TikTok.
// ?url=<link>  -> JSON { title, image }
// ?img=<link>  -> trả chính ảnh đó (để trình duyệt tải được)

const UA = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36",
  "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8"
};
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };
const ALLOWED_IMG_HOST = /(shopee|susercontent|tiktok|tiktokcdn|byteimg|ibyteimg|ttwstatic)/i;

function json(code, obj) {
  return { statusCode: code, headers: { ...CORS, "Content-Type": "application/json" }, body: JSON.stringify(obj) };
}

// Tìm shopid và itemid từ link cuối cùng sau khi chuyển hướng
function parseShopee(finalUrl) {
  let m = finalUrl.match(/\/opaanlp\/(\d+)\/(\d+)/) || finalUrl.match(/\/product\/(\d+)\/(\d+)/);
  if (m) return { shopid: m[1], itemid: m[2] };
  m = finalUrl.match(/-i\.(\d+)\.(\d+)/);
  if (m) return { shopid: m[1], itemid: m[2] };
  return null;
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

    if (!q.url) return json(400, { error: "Thiếu link sản phẩm" });

    // Mở link (có theo chuyển hướng). Link rút gọn Shopee thường chuyển hướng bằng JavaScript,
    // nên nếu chưa thấy mã sản phẩm thì tìm địa chỉ sản phẩm ngay trong nội dung trang.
    const page = await fetch(q.url, { headers: UA, redirect: "follow" });
    const finalUrl = page.url || q.url;
    const html = await page.text();
    const clean = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
    const isShopee = /shopee\./i.test(finalUrl) || /shopee\./i.test(q.url);

    if (isShopee) {
      let ids = parseShopee(finalUrl);
      if (!ids) {
        const m = clean.match(/https?:\/\/[a-z0-9.-]*shopee\.[a-z.]+\/[^\s"'<>]+/i);
        if (m) ids = parseShopee(m[0]);
      }
      if (!ids) return json(404, { error: "Không nhận ra mã sản phẩm từ link này. Vui lòng tải ảnh thủ công." });
      const api = await fetch(
        `https://shopee.vn/api/v4/item/get?itemid=${ids.itemid}&shopid=${ids.shopid}`,
        { headers: { ...UA, "Referer": `https://shopee.vn/product/${ids.shopid}/${ids.itemid}`, "X-Requested-With": "XMLHttpRequest" } }
      );
      const data = await api.json();
      const item = data && data.data && data.data.item;
      const hash = item && item.images && item.images[0];
      if (!hash) return json(404, { error: "Shopee không trả ảnh cho link này. Vui lòng tải ảnh thủ công." });
      return json(200, { title: item.name || "", image: `https://down-vn.img.susercontent.com/file/${hash}` });
    }

    // Trang khác: đọc thẻ og:image
    const image = meta(html, "og:image") || meta(html, "twitter:image");
    const title = meta(html, "og:title");
    if (!image) return json(404, { error: "Không lấy được ảnh từ link này. Vui lòng tải ảnh thủ công." });
    return json(200, { title, image });
  } catch (e) {
    return json(500, { error: "Lỗi máy chủ: " + e.message });
  }
};

function meta(html, name) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i"));
  if (a) return decode(a[1]);
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i"));
  return b ? decode(b[1]) : "";
}

function decode(s) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
