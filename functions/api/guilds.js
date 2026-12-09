import {
  verifySession,
  getSessionCookie
} from "../utils/session.js";

export async function onRequestGet({ request, env }) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  };

  function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers
    });
  }

  try {
    const session = await verifySession(
      getSessionCookie(request),
      env.SESSION_SECRET
    );

    if (!session) {
      return json({
        authenticated: false,
        error: "LOGIN_REQUIRED"
      }, 401);
    }

    if (
      !session.access_token ||
      !Number.isFinite(session.token_exp) ||
      session.token_exp <= Math.floor(Date.now() / 1000)
    ) {
      return json({
        error: "RELOGIN_REQUIRED"
      }, 401);
    }

    const response = await fetch(
      "https://discord.com/api/v10/users/@me/guilds",
      {
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      }
    );

    if (!response.ok) {
      console.error("DISCORD USER API STATUS:", response.status);
      return json({
        error: response.status === 401
          ? "RELOGIN_REQUIRED"
          : "DISCORD_API_ERROR"
      }, response.status === 401 ? 401 : 502);
    }

    const guilds = await response.json();

    let botGuildIds = null;

    if (env.DISCORD_BOT_TOKEN) {
      try {
        const ids = new Set();
        let after = "0";

        while (true) {
          const botResponse = await fetch(
            `https://discord.com/api/v10/users/@me/guilds?limit=200&after=${after}`,
            {
              headers: {
                Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`
              }
            }
          );

          if (!botResponse.ok) {
            throw new Error(`BOT_API_ERROR_${botResponse.status}`);
          }

          const botGuilds = await botResponse.json();

          for (const guild of botGuilds) {
            ids.add(guild.id);
          }

          if (botGuilds.length < 200) {
            break;
          }

          const next = botGuilds.reduce(
            (max, guild) =>
              BigInt(guild.id) > BigInt(max)
                ? guild.id
                : max,
            after
          );

          if (next === after) {
            throw new Error("PAGINATION_ERROR");
          }

          after = next;
        }

        botGuildIds = ids;

      } catch (error) {
  console.error("Bot guild check failed:",
    /^BOT_API_ERROR_\d{3}$/.test(error.message)
      ? error.message
      : "UNKNOWN_ERROR"
  );
  botGuildIds = null;
}
    }

    const manageableGuilds = guilds
      .filter(guild => {
        const permissions = BigInt(guild.permissions || "0");

        const administrator =
          (permissions & 8n) === 8n;

        const manageGuild =
          (permissions & 32n) === 32n;

        return guild.owner || administrator || manageGuild;
      })
      .map(guild => ({
        id: guild.id,
        name: guild.name,
        icon: guild.icon,
        owner: guild.owner,
        botInstalled: botGuildIds === null
          ? null
          : botGuildIds.has(guild.id)
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return json({
      authenticated: true,
      guilds: manageableGuilds
    });

  } catch {
    return json({
      error: "INTERNAL_SERVER_ERROR"
    }, 500);
  }
}
