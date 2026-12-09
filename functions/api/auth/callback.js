
import {
  createSession,
  sessionCookie
} from "../../utils/session.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookies = request.headers.get("Cookie") || "";
  const savedState = cookies
    .split(";")
    .map(c => c.trim())
    .find(c => c.startsWith("__Host-oauth_state="))
    ?.split("=")[1];

  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "Referrer-Policy": "no-referrer"
  });

  headers.append(
    "Set-Cookie",
    "__Host-oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
  );

  if (!code || !state || !savedState || state !== savedState) {
    return new Response("Giriş doğrulanamadı. Tekrar deneyin.", {
      status: 400,
      headers
    });
  }

  try {
    const tokenResponse = await fetch(
      "https://discord.com/api/v10/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          client_secret: env.DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code: code,
          redirect_uri: env.DISCORD_REDIRECT_URI
        })
      }
    );

    if (!tokenResponse.ok) {
      return new Response("Discord giriş hatası.", {
        status: 401,
        headers
      });
    }

    const token = await tokenResponse.json();

    const userResponse = await fetch(
      "https://discord.com/api/v10/users/@me",
      {
        headers: {
          Authorization: `Bearer ${token.access_token}`
        }
      }
    );

    if (!userResponse.ok) {
      return new Response("Kullanıcı bilgileri alınamadı.", {
        status: 401,
        headers
      });
    }

    const user = await userResponse.json();

    const session = await createSession(
      user,
      env.SESSION_SECRET,
      token.access_token,
      token.expires_in
    );

    headers.append("Set-Cookie", sessionCookie(session));
    headers.set("Location", "/dashboard.html");

    return new Response(null, {
      status: 303,
      headers
    });

  } catch {
    return new Response("Bir sunucu hatası oluştu.", {
      status: 500,
      headers
    });
  }
}
