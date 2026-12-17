// The database timer (migration 036) and the edge function must agree on the
// token format and the actions, or lifecycle mail stops without an error on screen.
import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8")
const sql = read("../../migrations/036_lifecycle_sweep_timer.sql")
const fn = read("../send-lifecycle-email/index.ts")

test("the timer's token format matches what the function accepts", () => {
  assert.match(sql, /'ypmsweep_' \|\| encode\(extensions\.gen_random_bytes\(32\), 'hex'\)/)
  assert.ok(fn.includes("/^ypmsweep_[0-9a-f]{64}$/"))
})

test("the timer calls both sweeps, and its token can do nothing else", () => {
  assert.match(sql, /'\{"action":"sweep"\}'/)
  assert.match(sql, /'\{"action":"recurring_sweep"\}'/)
  assert.ok(fn.includes('if (fromTimer && body.action !== "sweep" && body.action !== "recurring_sweep")'))
})

test("only the service role can check the token", () => {
  assert.match(sql, /revoke all on function public\.lifecycle_sweep_token_ok\(text\) from public, anon, authenticated;/)
  assert.match(sql, /grant execute on function public\.lifecycle_sweep_token_ok\(text\) to service_role;/)
})
