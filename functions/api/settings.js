
import {
  verifySession,
  getSessionCookie
} from "../utils/session.js";

const MODULES = [
  "music_enabled",
  "moderation_enabled",
  "ticket_enabled",
  "level_enabled",
  "fun_enabled",
  "welcome_enabled"
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function authorize(request, env, guildId) {
  if (!/^\d{17,20}$/.test(guildId || "")) {
    return json({ error: "INVALID_GUILD_ID" }, 400);
  }

  const session = await verifySession(
    getSessionCookie(request),
    env.SESSION_SECRET
  );

  if (
    !session ||
    !session.access_token ||
    !Number.isFinite(session.token_exp) ||
    session.token_exp <= Math.floor(Date.now() / 1000)
  ) {
    return json({ error: "LOGIN_REQUIRED" }, 401);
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
    return json(
      { error: "DISCORD_API_ERROR" },
      response.status === 401 ? 401 : 502
    );
  }

  const guilds = await response.json();

  const guild = guilds.find(
    g => g.id === guildId
  );

  if (!guild) {
    return json({ error: "ACCESS_DENIED" }, 403);
  }

  const permissions = BigInt(guild.permissions || "0");

  const allowed =
    guild.owner ||
    (permissions & 8n) === 8n ||
    (permissions & 32n) === 32n;

  if (!allowed) {
    return json({ error: "ACCESS_DENIED" }, 403);
  }

  if (!env.DISCORD_BOT_TOKEN || !env.DB) {
    return json({ error: "SERVER_CONFIGURATION_ERROR" }, 503);
  }

  const botResponse = await fetch(
    `https://discord.com/api/v10/guilds/${guildId}`,
    {
      headers: {
        Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`
      }
    }
  );

  if (!botResponse.ok) {
    if ([403, 404].includes(botResponse.status)) {
      return json({ error: "BOT_NOT_INSTALLED" }, 403);
    }

    return json({ error: "BOT_API_ERROR" }, 502);
  }

  return null;
}

async function ensureSettings(env, guildId) {
  await env.DB.prepare(`
    INSERT OR IGNORE INTO guild_settings (guild_id)
    VALUES (?)
  `).bind(guildId).run();
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const guildId = url.searchParams.get("guild_id");

    const denied = await authorize(
      request, env, guildId
    );

    if (denied) return denied;

    await ensureSettings(env, guildId);

    const settings = await env.DB.prepare(`
      SELECT * FROM guild_settings
      WHERE guild_id = ?
    `).bind(guildId).first();

    return json({
      success: true,
      settings
    });

  } catch {
    console.error("SETTINGS_READ_FAILED");

    return json({
      error: "INTERNAL_SERVER_ERROR"
    }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const origin = request.headers.get("Origin");

    if (origin !== new URL(request.url).origin) {
      return json({ error: "INVALID_ORIGIN" }, 403);
    }

    if (
      !request.headers.get("Content-Type")
        ?.includes("application/json")
    ) {
      return json({ error: "INVALID_CONTENT_TYPE" }, 415);
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return json({ error: "INVALID_JSON" }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "INVALID_BODY" }, 400);
    }

    const guildId = body.guild_id;

    const denied = await authorize(
      request, env, guildId
    );

    if (denied) return denied;

    const updates = [];
    const values = [];

    if (body.language !== undefined) {
      if (!["tr", "en"].includes(body.language)) {
        return json({
          error: "INVALID_LANGUAGE"
        }, 400);
      }

      updates.push("language = ?");
      values.push(body.language);
    }

    for (const module of MODULES) {
      if (body[module] === undefined) continue;

      if (![true, false, 0, 1].includes(body[module])) {
        return json({
          error: "INVALID_MODULE_VALUE"
        }, 400);
      }

      updates.push(`${module} = ?`);
      values.push(body[module] ? 1 : 0);
    }
    if (body.music_commands !== undefined) {
      const commands = body.music_commands;

      const allowedCommands = [
        "play",
        "pause",
        "resume",
        "skip",
        "queue",
        "volume",
        "leave",
        "help"
      ];

      if (
        !commands ||
        typeof commands !== "object" ||
        Array.isArray(commands)
      ) {
        return json({
          error: "INVALID_MUSIC_COMMANDS"
        }, 400);
      }

      const cleaned = {};
      const used = new Set();

      for (const [key, value] of Object.entries(commands)) {
        if (!allowedCommands.includes(key)) {
          return json({
            error: "INVALID_COMMAND_TYPE"
          }, 400);
        }

        if (typeof value !== "string") {
          return json({
            error: "INVALID_COMMAND"
          }, 400);
        }

        const command = value.trim().normalize("NFC");

        if (
          command.length < 1 ||
          command.length > 32 ||
          /[\s\p{C}]/u.test(command)
        ) {
          return json({
            error: "INVALID_COMMAND_FORMAT"
          }, 400);
        }

        const normalized = command.toLowerCase();

        if (used.has(normalized)) {
          return json({
            error: "DUPLICATE_COMMAND"
          }, 400);
        }

        used.add(normalized);
        cleaned[key] = command;
      }

      updates.push("music_commands = ?");
      values.push(JSON.stringify(cleaned));
    }
        if (body.moderation_settings !== undefined) {
      const settings = body.moderation_settings;

      if (
        !settings ||
        typeof settings !== "object" ||
        Array.isArray(settings)
      ) {
        return json({
          error: "INVALID_MODERATION_SETTINGS"
        }, 400);
      }

      const cleaned = {};

      const booleanFields = [
        "anti_spam",
        "anti_advertising",
        "anti_profanity"
      ];

      for (const key of booleanFields) {
        if (settings[key] === undefined) continue;

        if (typeof settings[key] !== "boolean") {
          return json({
            error: "INVALID_MODERATION_VALUE"
          }, 400);
        }

        cleaned[key] = settings[key];
      }

      const idFields = [
        "log_channel_id",
        "moderator_role_id",
        "admin_role_id"
      ];

      for (const key of idFields) {
        if (settings[key] === undefined) continue;

        const value = settings[key];

        if (
          typeof value !== "string" ||
          (value !== "" && !/^\d{17,20}$/.test(value))
        ) {
          return json({
            error: "INVALID_MODERATION_ID"
          }, 400);
        }

        cleaned[key] = value;
      }

      updates.push("moderation_settings = ?");
      values.push(JSON.stringify(cleaned));
    }
    if (updates.length === 0) {
      return json({ error: "NO_CHANGES" }, 400);
    }

    await ensureSettings(env, guildId);

    updates.push("updated_at = CURRENT_TIMESTAMP");

    await env.DB.prepare(`
      UPDATE guild_settings
      SET ${updates.join(", ")}
      WHERE guild_id = ?
    `).bind(...values, guildId).run();

    const settings = await env.DB.prepare(`
      SELECT * FROM guild_settings
      WHERE guild_id = ?
    `).bind(guildId).first();

    return json({
      success: true,
      settings
    });

  } catch {
    console.error("SETTINGS_UPDATE_FAILED");

    return json({
      error: "INTERNAL_SERVER_ERROR"
    }, 500);
  }
}
