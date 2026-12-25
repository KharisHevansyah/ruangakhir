const json = (data, status = 200, origin = "*") =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type, authorization",
      "access-control-max-age": "86400"
    }
  });

const error = (message, status = 400, origin = "*") =>
  json({ error: message }, status, origin);

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new Error("Invalid JSON body");
  }
}

function b64(bytes) {
  let s = "";
  for (const byte of bytes) s += String.fromCharCode(byte);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

function keyBytes(value) {
  if (!value) throw new Error("TOKEN_ENC_KEY is required");
  try {
    const decoded = unb64(value);
    if (decoded.length === 32) return decoded;
  } catch {}
  if (/^[0-9a-f]{64}$/i.test(value)) {
    return Uint8Array.from(value.match(/.{2}/g), x => parseInt(x, 16));
  }
  const encoded = new TextEncoder().encode(value);
  if (encoded.length === 32) return encoded;
  throw new Error("TOKEN_ENC_KEY must decode to 32 bytes");
}

async function encryptToken(token, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes(secret),
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(token)
  );
  return `${b64(iv)}.${b64(new Uint8Array(ciphertext))}`;
}

async function decryptToken(value, secret) {
  const [ivPart, dataPart] = String(value).split(".");
  if (!ivPart || !dataPart) throw new Error("Invalid encrypted token");
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes(secret),
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(ivPart) },
    key,
    unb64(dataPart)
  );
  return new TextDecoder().decode(plaintext);
}

function userIdFrom(body, request) {
  return body.userId || request.headers.get("x-user-id");
}

async function addUser(env, userId) {
  const users = (await env.RA_KV.get("users", "json")) || [];
  if (!users.includes(userId)) {
    users.push(userId);
    await env.RA_KV.put("users", JSON.stringify(users));
  }
}

function actionItems(text) {
  return String(text)
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean)
    .filter(s => /\b(todo|action|must|need to|should|please|follow up|revisi|perlu|harus|akan|tambah|ubah|hapus|lengkapi|perbaiki)\b/i.test(s))
    .map(s => s.replace(/^[-*]\s*/, ""))
    .slice(0, 10);
}

async function summarize(body, env) {
  const text = String(body.text || "").trim();
  if (!text) throw new Error("text is required");

  if (env.AI_API_KEY) {
    const base = (env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.AI_API_KEY}`
      },
      body: JSON.stringify({
        model: env.AI_MODEL || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "Summarize the text briefly and extract actionable action items as a JSON object with summary and actionItems."
          },
          { role: "user", content: text }
        ],
        temperature: 0.2,
        response_format: { type: "json_object" }
      })
    });
    if (!response.ok) throw new Error("AI provider request failed");
    const result = await response.json();
    const content = result.choices?.[0]?.message?.content || "{}";
    try {
      return JSON.parse(content);
    } catch {
      return { summary: content, actionItems: actionItems(text) };
    }
  }

  return {
    summary: text.split(/(?<=[.!?])\s+/).slice(0, 2).join(" "),
    actionItems: actionItems(text)
  };
}

async function handle(request, env) {
  const origin = env.ALLOWED_ORIGIN || "*";
  const url = new URL(request.url);

  if (request.method === "OPTIONS") return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type, authorization",
      "access-control-max-age": "86400"
    }
  });

  if (url.pathname === "/health") {
    if (request.method !== "GET") return error("Method not allowed", 405, origin);
    return json({ status: "ok" }, 200, origin);
  }

  if (request.method !== "POST") return error("Method not allowed", 405, origin);

  try {
    if (url.pathname === "/auth/token") {
      const body = await readJson(request);
      const userId = userIdFrom(body, request);
      if (!body.code || !userId) throw new Error("code and userId are required");

      const params = new URLSearchParams({
        code: body.code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: body.redirectUri || env.GOOGLE_REDIRECT_URI || "",
        grant_type: "authorization_code"
      });
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: params
      });
      const data = await response.json();
      if (!response.ok) return error(data.error_description || "Token exchange failed", 502, origin);
      if (data.refresh_token) {
        await env.RA_KV.put(`oauth:${userId}`, JSON.stringify({
          refreshToken: await encryptToken(data.refresh_token, env.TOKEN_ENC_KEY),
          updatedAt: new Date().toISOString()
        }));
        await addUser(env, userId);
      }
      return json({
        access_token: data.access_token,
        expires_in: data.expires_in,
        token_type: data.token_type
      }, 200, origin);
    }

    if (url.pathname === "/auth/refresh") {
      const body = await readJson(request);
      const userId = userIdFrom(body, request);
      if (!userId) throw new Error("userId is required");
      const stored = await env.RA_KV.get(`oauth:${userId}`, "json");
      if (!stored?.refreshToken) return error("No refresh token found", 404, origin);
      const refreshToken = await decryptToken(stored.refreshToken, env.TOKEN_ENC_KEY);
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          refresh_token: refreshToken,
          grant_type: "refresh_token"
        })
      });
      const data = await response.json();
      if (!response.ok) return error(data.error_description || "Refresh failed", 502, origin);
      return json({
        access_token: data.access_token,
        expires_in: data.expires_in,
        token_type: data.token_type
      }, 200, origin);
    }

    if (url.pathname === "/push/subscribe") {
      const body = await readJson(request);
      const userId = userIdFrom(body, request);
      if (!userId || !body.subscription) throw new Error("userId and subscription are required");
      await env.RA_KV.put(`push:${userId}`, JSON.stringify(body.subscription));
      await addUser(env, userId);
      return json({ ok: true }, 200, origin);
    }

    if (url.pathname === "/ai/summarize") {
      return json(await summarize(await readJson(request), env), 200, origin);
    }

    return error("Not found", 404, origin);
  } catch (e) {
    return error(e.message || "Request failed", 400, origin);
  }
}

export default {
  async fetch(request, env) {
    return handle(request, env);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const users = (await env.RA_KV.get("users", "json")) || [];
      const now = new Date().toISOString();
      for (const userId of users) {
        const items = (await env.RA_KV.get(`digest:${userId}`, "json")) || [];
        const digest = {
          userId,
          generatedAt: now,
          summary: items.length ? `Weekly digest with ${items.length} item(s).` : "No new items this week.",
          items
        };
        await env.RA_KV.put(`digest:${userId}:latest`, JSON.stringify(digest));
        console.log("weekly_digest", digest);
      }
    })());
  }
};
