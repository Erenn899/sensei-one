const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decode(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

async function getKey(secret) {
  if (!secret) {
    throw new Error("SESSION_SECRET missing");
  }

  const bytes = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(secret)
  );

  return crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function createSession(user, secret, accessToken, expiresIn) {
  const key = await getKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const payload = {
    id: user.id,
    username: user.username,
    global_name: user.global_name || null,
    avatar: user.avatar || null,
    access_token: accessToken || null,
token_exp: Math.floor(Date.now() / 1000) + (expiresIn || 0),
    exp: Math.floor(Date.now() / 1000) + 86400
  };

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(payload))
  );

  return encode(iv) + "." + encode(new Uint8Array(encrypted));
}

export async function verifySession(token, secret) {
  try {
    if (!token) return null;

    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const key = await getKey(secret);

    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(parts[0]) },
      key,
      decode(parts[1])
    );

    const session = JSON.parse(decoder.decode(decrypted));

    if (!session.id || !Number.isFinite(session.exp)) {
      return null;
    }

    if (session.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

export function getSessionCookie(request) {
  const cookies = request.headers.get("Cookie") || "";

  return cookies
    .split(";")
    .map(c => c.trim())
    .find(c => c.startsWith("__Host-sensei_session="))
    ?.slice("__Host-sensei_session=".length) || null;
}

export function sessionCookie(token) {
  return `__Host-sensei_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`;
}

export function clearSessionCookie() {
  return "__Host-sensei_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
