function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export async function onRequestGet({ request, env }) {
  try {
    if (!env.BOT_API_SECRET || !env.DB) {
      return json({
        error: "SERVER_CONFIGURATION_ERROR"
      }, 503);
    }

    const authorization = request.headers.get("Authorization");

    if (authorization !== `Bearer ${env.BOT_API_SECRET}`) {
      return json({
        error: "UNAUTHORIZED"
      }, 401);
    }

    const url = new URL(request.url);
    const guildId = url.searchParams.get("guild_id");

    if (!/^\d{17,20}$/.test(guildId || "")) {
      return json({
        error: "INVALID_GUILD_ID"
      }, 400);
    }

    await env.DB.prepare(`
      INSERT OR IGNORE INTO guild_settings (guild_id)
      VALUES (?)
    `).bind(guildId).run();

    const settings = await env.DB.prepare(`
      SELECT
        guild_id,
        language,
        music_enabled,
        moderation_enabled,
        ticket_enabled,
        level_enabled,
        fun_enabled,
                welcome_enabled,
                music_commands,
        moderation_settings,
        moderation_commands,
        updated_at
      FROM guild_settings
      WHERE guild_id = ?
    `).bind(guildId).first();

    return json({
      success: true,
      settings
    });

  } catch {
    console.error("BOT_SETTINGS_READ_FAILED");

    return json({
      error: "INTERNAL_SERVER_ERROR"
    }, 500);
  }
}
