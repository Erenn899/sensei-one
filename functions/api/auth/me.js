import {
  verifySession,
  getSessionCookie
} from "../../utils/session.js";

export async function onRequestGet({ request, env }) {
  const token = getSessionCookie(request);

  const session = await verifySession(
    token,
    env.SESSION_SECRET
  );

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  };

  if (!session) {
    return new Response(
      JSON.stringify({ authenticated: false }),
      { status: 401, headers }
    );
  }

  return new Response(
    JSON.stringify({
      authenticated: true,
      user: {
        id: session.id,
        username: session.username,
        global_name: session.global_name,
        avatar: session.avatar
      }
    }),
    { status: 200, headers }
  );
}
