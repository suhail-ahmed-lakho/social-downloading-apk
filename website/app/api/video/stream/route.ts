import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function sanitizeFilename(name: string): string {
  return name
    .replace(/[^\w\s.-]/gi, "")
    .trim()
    .slice(0, 80) || "OmniSaver_Media";
}


const ALLOWED_EXTS = new Set(["mp4", "mp3", "m4a", "jpg", "jpeg", "png", "webp"]);
const ALLOWED_HOST_SUFFIXES = [
  "tiktokcdn.com", "tiktokcdn-us.com", "tiktok.com", "cdninstagram.com",
  "fbcdn.net", "instagram.com", "pinimg.com", "pinterest.com",
  "googlevideo.com", "ytimg.com", "googleusercontent.com", "twimg.com",
  "rapidcdn.app", "akamaized.net", "akamaihd.net", "cloudfront.net",
  "fastly.net", "vimeocdn.com", "dmcdn.net",
];

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  return h.includes(":"); // raw IPv6 literals not proxied
}

function isAllowedMediaUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (isPrivateHost(host)) return false;
    return ALLOWED_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s));
  } catch {
    return false;
  }
}

async function fetchAllowed(url: string, headers: Record<string, string>): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(current, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      const next = new URL(loc, current).toString();
      if (!isAllowedMediaUrl(next)) throw new Error("Redirect to disallowed host");
      current = next;
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects");
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const mediaUrl = searchParams.get("url");
    const rawTitle = searchParams.get("title") || "OmniSaver_Download";
    const ext = searchParams.get("format") || "mp4";

    if (!mediaUrl || !isAllowedMediaUrl(mediaUrl)) {
      return NextResponse.json({ error: "Media URL host is not allowed" }, { status: 403 });
    }
    if (!ALLOWED_EXTS.has(ext.toLowerCase())) {
      return NextResponse.json({ error: "Unsupported format" }, { status: 400 });
    }

    const cleanTitle = sanitizeFilename(rawTitle);
    const filename = `${cleanTitle}.${ext}`;

    // Request headers to bypass hotlinking and CDN restrictions
    const headers: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "*/*",
      "Accept-Encoding": "identity",
    };

    if (mediaUrl.includes("tiktokcdn.com") || mediaUrl.includes("tiktok.com")) {
      headers["Referer"] = "https://www.tiktok.com/";
    } else if (mediaUrl.includes("instagram.com") || mediaUrl.includes("cdninstagram.com") || mediaUrl.includes("fbcdn.net")) {
      headers["Referer"] = "https://www.instagram.com/";
    } else if (mediaUrl.includes("twimg.com") || mediaUrl.includes("twitter.com") || mediaUrl.includes("x.com")) {
      headers["Referer"] = "https://twitter.com/";
    } else if (mediaUrl.includes("pinimg.com") || mediaUrl.includes("pinterest.com")) {
      headers["Referer"] = "https://www.pinterest.com/";
    }

    const rangeHeader = req.headers.get("range");
    if (rangeHeader) {
      headers["Range"] = rangeHeader;
    }

    const upstreamRes = await fetchAllowed(mediaUrl, headers);

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return NextResponse.json({ error: "Upstream media unavailable" }, { status: 502 });
    }

    // Strict media-compatible MIME types
    let contentType = "video/mp4";
    const lowerExt = ext.toLowerCase();
    if (lowerExt === "mp3") {
      contentType = "audio/mpeg";
    } else if (lowerExt === "m4a") {
      contentType = "audio/mp4";
    } else if (lowerExt === "jpg" || lowerExt === "jpeg") {
      contentType = "image/jpeg";
    } else if (lowerExt === "png") {
      contentType = "image/png";
    } else if (lowerExt === "webp") {
      contentType = "image/webp";
    }

    const rawContentType = upstreamRes.headers.get("content-type");
    if (rawContentType && (rawContentType.startsWith("video/") || rawContentType.startsWith("audio/") || rawContentType.startsWith("image/"))) {
      contentType = rawContentType;
    }

    const contentLength = upstreamRes.headers.get("content-length");
    const contentRange = upstreamRes.headers.get("content-range");

    const responseHeaders: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "Access-Control-Allow-Origin": "*",
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
    };

    if (contentLength) responseHeaders["Content-Length"] = contentLength;
    if (contentRange) responseHeaders["Content-Range"] = contentRange;

    return new Response(upstreamRes.body as any, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Stream failed";
    console.error("[Stream API Error]", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
