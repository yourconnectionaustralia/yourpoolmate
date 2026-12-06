// File: supabase/functions/feedback-alert/index.ts
// Deno runtime — NOT Node.js
//
// Called by the in-app feedback panel right after it saves a round:
//   POST { "id": "<feedback_rounds.id>" }  ->  { ok: true, result }
// Emails the saved round to the owner inbox once (_shared/feedback-alert.js).
// The id is only a pointer: the email is built from the row as saved, only a
// round saved in the last 15 minutes and not yet sent goes out, and a repeat
// call does nothing. Guests have the anon JWT, so JWT verification stays on.
//
// Secrets: RESEND_API_KEY, OWNER_ALERT_EMAIL (optional), plus the
// auto-provided SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { withCors } from "../_shared/cors.js"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import { sendFeedbackAlert } from "../_shared/feedback-alert.js"

const CORS = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } })

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  if (req.method !== "POST") return json({ error: "Method not allowed", code: "METHOD" }, 405)

  let id: unknown
  try {
    const raw = await req.text()
    if (raw.length > 500) return json({ error: "Body too large", code: "TOO_LARGE" }, 400)
    id = JSON.parse(raw || "{}")?.id
  } catch {
    return json({ error: "Bad JSON", code: "BAD_JSON" }, 400)
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const result = await sendFeedbackAlert({
    db,
    id,
    resendKey: Deno.env.get("RESEND_API_KEY") ?? "",
    ownerEmail: Deno.env.get("OWNER_ALERT_EMAIL") ?? "",
  })
  if (result === "bad_id") return json({ error: "Unknown feedback round", code: "BAD_ID" }, 400)
  return json({ ok: true, result })
}))
