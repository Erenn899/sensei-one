import {
  clearSessionCookie
} from "../../utils/session.js";

export async function onRequestPost() {
  return new Response(null, {
    status: 303,
    headers: {
      "Location": "/",
      "Set-Cookie": clearSessionCookie(),
      "Cache-Control": "no-store"
    }
  });
}
