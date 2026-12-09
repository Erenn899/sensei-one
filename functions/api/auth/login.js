export async function onRequestGet({ env }) {
  const clientId = env.DISCORD_CLIENT_ID;
  const redirectUri = env.DISCORD_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    return new Response("OAuth configuration missing.", {
      status: 500
    });
  }

  const state = crypto.randomUUID();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify guilds",
    state: state
  });

  return new Response(null, {
    status: 302,
    headers: {
      "Location":
        "https://discord.com/oauth2/authorize?" +
        params.toString(),
      "Set-Cookie":
        `__Host-oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      "Cache-Control": "no-store"
    }
  });
}export async function onRequestGet({ env }) {
  const clientId = env.DISCORD_CLIENT_ID;
  const redirectUri = env.DISCORD_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    return new Response("OAuth configuration missing.", {
      status: 500
    });
  }

  const state = crypto.randomUUID();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify guilds",
    state: state
  });

  return new Response(null, {
    status: 302,
    headers: {
      "Location":
        "https://discord.com/oauth2/authorize?" +
        params.toString(),
      "Set-Cookie":
        `__Host-oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      "Cache-Control": "no-store"
    }
  });
}
