// Vocal Tuner's own backend: the routes the plan declares and worker.mjs serves.
// Everything here runs on the site's own Worker with the site's own D1 (DB).
// Free-first launch (owner decision, 2026-12): no page links checkout, but the
// pay path exists and behaves per .shipsite/plan/backend-contract.md —
// /api/pay/checkout answers 503 payments_not_connected until the owner's
// payment keys are on the Worker, and turns itself on when they are.

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { location, "cache-control": "no-store" } });
}

// ---------------------------------------------------------------- session cookie

function b64urlEncode(bytes) {
  let str = "";
  for (const b of new Uint8Array(bytes)) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str) {
  str = str.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  return atob(str);
}

function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signValue(env, value) {
  const key = await hmacKey(env.GOOGLE_CLIENT_SECRET);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return `${value}.${b64urlEncode(sig)}`;
}

async function verifyValue(env, signed) {
  const dot = signed.lastIndexOf(".");
  if (dot < 1) return null;
  const value = signed.slice(0, dot);
  let sigBytes;
  try { sigBytes = Uint8Array.from(b64urlDecode(signed.slice(dot + 1)), (c) => c.charCodeAt(0)); } catch { return null; }
  const key = await hmacKey(env.GOOGLE_CLIENT_SECRET);
  const good = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(value));
  if (!good) return null;
  return value;
}

export async function getUser(request, env) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = /(?:^|;\s*)vt_session=([^;]+)/.exec(cookie);
  if (!match || !env.GOOGLE_CLIENT_SECRET) return null;
  const value = await verifyValue(env, match[1]);
  if (!value || !value.startsWith("u:")) return null;
  const [subject, issued] = value.slice(2).split("|");
  const age = Date.now() / 1000 - Number(issued || 0);
  if (!Number.isFinite(age) || age < 0 || age > 60 * 24 * 3600) return null;
  return { subject };
}

// ---------------------------------------------------------------- entitlements

// The pricing contract's plans, one place, read by /api/pay/plan and by the
// server-side session allowance.
export const PLANS = [
  { id: "free", name: "Free", price_usd: 0, period: "month", saved_sessions_per_month: 0, downloadable_recordings_per_month: 0, synced_devices: 0, uses_per_month: null },
  { id: "premium", name: "Premium", price_usd: 6, period: "month", saved_sessions_per_month: 500, downloadable_recordings_per_month: 100, synced_devices: 5, uses_per_month: 100 },
  { id: "premium-annual", name: "Premium", price_usd: 60, period: "year", saved_sessions_per_month: 500, downloadable_recordings_per_month: 100, synced_devices: 5, uses_per_month: 100 },
];

export async function planFor(env, subject) {
  if (!subject) return "free";
  const row = await env.DB.prepare(
    "SELECT plan, status, period_end FROM shipsite_subscriptions WHERE user_subject = ? AND (status = 'active' OR status = 'trialing') ORDER BY updated_at DESC LIMIT 1"
  ).bind(subject).first();
  if (!row) return "free";
  if (!(Date.parse(row.period_end) > Date.now())) return "free";
  return row.plan === "premium" || row.plan === "premium-annual" ? row.plan : "free";
}

function currentPeriod() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function paymentKeysBound(env) {
  const key = env.STRIPE_SECRET_KEY || env.PAYMENT_SECRET_KEY || "";
  return key.startsWith("sk_live_") || key.startsWith("rk_live_") || key.startsWith("sk_test_");
}

function paymentMode(env) {
  return (env.STRIPE_SECRET_KEY || env.PAYMENT_SECRET_KEY || "").startsWith("sk_live_") ? "live" : "test";
}

// Tier id for a subscription event's price id; checkout writes the tier into
// the session metadata, subscription events only carry the price.
function tierFromPrice(env, priceId) {
  if (!priceId) return null;
  const annual = env.PAYMENT_PRICE_PREMIUM_ANNUAL || env.STRIPE_PRICE_PREMIUM_ANNUAL;
  const monthly = env.PAYMENT_PRICE_PREMIUM_MONTHLY || env.STRIPE_PRICE_PREMIUM_MONTHLY;
  return priceId === annual ? "premium-annual" : priceId === monthly ? "premium" : null;
}

// ---------------------------------------------------------------- Google sign-in

function signInReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

async function googleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return redirect(`${url.origin}/?sign-in=failed`);
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return redirect(`${url.origin}/?sign-in=failed`);
  const tokens = await tokenRes.json();
  const claimsPart = String(tokens.id_token || "").split(".")[1];
  if (!claimsPart) return redirect(`${url.origin}/?sign-in=failed`);
  let claims;
  try {
    claims = JSON.parse(b64urlDecode(claimsPart));
  } catch {
    return redirect(`${url.origin}/?sign-in=failed`);
  }
  const subject = String(claims.sub || "");
  if (!subject) return redirect(`${url.origin}/?sign-in=failed`);
  const signed = await signValue(env, `u:${subject}|${Math.floor(Date.now() / 1000)}`);
  return new Response(null, {
    status: 302,
    headers: {
      location: `${url.origin}/?signed-in=1`,
      "set-cookie": `vt_session=${signed}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 24 * 3600}`,
      "cache-control": "no-store",
    },
  });
}

// ---------------------------------------------------------------- Stripe

async function stripeApi(env, path, params) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY || env.PAYMENT_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  const data = await res.json();
  return { ok: res.ok, data };
}

async function verifyStripeSignature(request, env, body) {
  const secret = env.STRIPE_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return false;
  const header = request.headers.get("stripe-signature") || "";
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const t = parts.t;
  const given = parts.v1;
  if (!t || !given) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
  const expected = b64urlEncode(sig);
  if (expected.length !== given.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

async function stripeWebhook(request, env) {
  const body = await request.text();
  if (!(await verifyStripeSignature(request, env, body))) {
    return json({ error: "invalid_signature" }, 400);
  }
  let event;
  try {
    event = JSON.parse(body);
  } catch {
    return json({ error: "invalid_payload" }, 400);
  }
  if (!event?.id || !event?.type) return json({ error: "invalid_payload" }, 400);
  // Idempotency: the event id is the analytics table's primary key.
  const stored = await env.DB.prepare(
    "INSERT OR IGNORE INTO shipsite_events (id, name, path, props_json, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(`pay:${event.id}`, event.type, "/api/pay/webhook", body.slice(0, 4000), new Date().toISOString()).run();
  if (!stored.meta.changes) return json({ received: true, duplicate: true });

  const type = event.type;
  const sub = event.data?.object ?? {};
  const isSubscription = type === "customer.subscription.created" || type === "customer.subscription.updated" || type === "customer.subscription.deleted";
  const isCheckoutDone = type === "checkout.session.completed";
  if (!isSubscription && !isCheckoutDone) return json({ received: true });

  let plan = null;
  let status = null;
  let subscriptionId = null;
  let priceId = null;
  let subject = sub?.metadata?.user_subject || sub?.client_reference_id || null;
  let periodEnd = null;
  if (isCheckoutDone) {
    subscriptionId = sub.subscription || null;
    // The checkout.session.completed event carries no subscription state; the
    // customer.subscription.* events that follow carry the price, status and
    // period, and those update the entitlement row above.
  }
  if (isSubscription) {
    subscriptionId = sub.id;
    priceId = sub.items?.data?.[0]?.price?.id || null;
    status = sub.status || null;
    periodEnd = sub.items?.data?.[0]?.current_period_end
      ? new Date(sub.items.data[0].current_period_end * 1000).toISOString()
      : sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
    plan = status === "active" || status === "trialing" ? tierFromPrice(env, priceId) : null;
  }
  // Checkout completion is not a subscription entitlement.
  if (isCheckoutDone) return json({ received: true });
  if (!subscriptionId) return json({ received: true });
  if (subject) {
    await env.DB.prepare(
      `INSERT INTO shipsite_subscriptions (id, user_subject, provider, subscription_id, price_id, plan, status, period_end, created_at, updated_at)
       VALUES (?, ?, 'stripe', ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET user_subject = excluded.user_subject, status = excluded.status, plan = excluded.plan, period_end = excluded.period_end, updated_at = excluded.updated_at`
    ).bind(`stripe:${subscriptionId}`, subject, subscriptionId, priceId, plan || "free", status || "canceled", periodEnd, new Date().toISOString(), new Date().toISOString()).run();
  }
  return json({ received: true });
}

// ---------------------------------------------------------------- sessions API

const SESSION_KINDS = new Set(["tuner", "range_test", "phrase"]);

async function sessionsList(request, env, user) {
  const { results } = await env.DB.prepare(
    "SELECT id, kind, note, range_json, cents_trace_json, created_at, period FROM saved_sessions WHERE user_subject = ? ORDER BY created_at DESC LIMIT 200"
  ).bind(user.subject).all();
  const plan = await planFor(env, user.subject);
  const limits = PLANS.find((p) => p.id === plan);
  return json({
    plan,
    limits: { saved_sessions_per_month: limits.saved_sessions_per_month, downloadable_recordings_per_month: limits.downloadable_recordings_per_month, synced_devices: limits.synced_devices, uses_per_month: limits.uses_per_month },
    sessions: results.map((r) => ({
      id: r.id,
      kind: r.kind,
      note: r.note,
      range: r.range_json ? JSON.parse(r.range_json) : null,
      cents_trace: r.cents_trace_json ? JSON.parse(r.cents_trace_json) : null,
      created_at: r.created_at,
    })),
  });
}

async function sessionsCreate(request, env, user) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const id = String(body.id || "");
  const kind = String(body.kind || "");
  if (!id || id.length > 64) return json({ error: "id_required" }, 400);
  if (!SESSION_KINDS.has(kind)) return json({ error: "invalid_kind" }, 400);
  // Idempotency: the same id returns the row it already made.
  const existing = await env.DB.prepare("SELECT id, kind, note, range_json, cents_trace_json, created_at FROM saved_sessions WHERE id = ? AND user_subject = ?")
    .bind(id, user.subject).first();
  if (existing) return json({ saved: true, duplicate: true, session: existing });
  const plan = await planFor(env, user.subject);
  const limits = PLANS.find((p) => p.id === plan);
  const period = currentPeriod();
  const { n_rows } = await env.DB.prepare("SELECT COUNT(*) AS n_rows FROM saved_sessions WHERE user_subject = ? AND period = ?")
    .bind(user.subject, period).first();
  if (plan === "free") {
    return json({ error: "session_limit_reached", limit: 0, plan: "free" }, 403);
  }
  if (n_rows >= limits.saved_sessions_per_month) {
    return json({ error: "month_limit_reached", limit: limits.saved_sessions_per_month, plan }, 429);
  }
  // Rate limit: 60 writes/hour/session (contract §2).
  const { n_hour } = await env.DB.prepare(
    "SELECT COUNT(*) AS n_hour FROM saved_sessions WHERE user_subject = ? AND created_at > ?"
  ).bind(user.subject, new Date(Date.now() - 3600 * 1000).toISOString()).first();
  if (n_hour >= 60) return json({ error: "rate_limited" }, 429);
  const createdAt = typeof body.created_at === "string" ? body.created_at : new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO saved_sessions (id, user_subject, kind, note, range_json, cents_trace_json, created_at, period) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    id,
    user.subject,
    kind,
    body.note ? String(body.note).slice(0, 200) : null,
    Array.isArray(body.range) ? JSON.stringify(body.range.slice(0, 2)) : null,
    body.cents_trace == null ? null : JSON.stringify(body.cents_trace),
    createdAt,
    period
  ).run();
  return json({ saved: true, id }, 201);
}

// ---------------------------------------------------------------- contact

async function contact(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const email = String(body.email || "").trim();
  const message = String(body.message || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Please give an email we can reply to." }, 400);
  if (!message || message.length > 5000) return json({ error: "Please write your message (up to 5000 characters)." }, 400);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const rateRow = await env.DB.prepare("SELECT count FROM shipsite_contact_rate WHERE visitor = ? AND day = ?").bind(ip, day).first();
  if ((rateRow?.count ?? 0) >= 30) return json({ error: "Too many messages today. Please try again tomorrow." }, 429);
  await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(crypto.randomUUID(), "/contact/", JSON.stringify({ email, message }), new Date().toISOString()).run();
  await env.DB.prepare(
    "INSERT INTO shipsite_contact_rate (visitor, day, count) VALUES (?, ?, 1) ON CONFLICT(visitor, day) DO UPDATE SET count = count + 1"
  ).bind(ip, day).run();
  return json({ ok: true });
}

// First-party analytics events: the measurement kit posts each step here
// (sendBeacon or a keepalive fetch) and the site records it in D1. Best-effort
// on both sides: the page never waits on the answer, a record that fails to
// store must not turn into a 5xx the page's tool loop would show.
async function recordEvents(request, env) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const events = Array.isArray(payload) ? payload : [payload];
  const rows = [];
  for (const event of events.slice(0, 25)) {
    if (!event || typeof event !== "object") continue;
    const name = typeof event.name === "string" ? event.name : "";
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) continue;
    const props = typeof event.props === "object" && event.props !== null ? { ...event.props } : {};
    if (typeof event.sid === "string" && event.sid) props.sid = event.sid;
    rows.push([
      crypto.randomUUID(),
      name,
      typeof event.path === "string" ? event.path.slice(0, 512) : null,
      JSON.stringify(props),
      new Date().toISOString(),
    ]);
  }
  if (rows.length) {
    try {
      await env.DB.batch(rows.map(([id, name, path, props_json, created_at]) =>
        env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props_json, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(id, name, path, props_json, created_at)));
    } catch {
      // the record is best-effort; the visitor's page never depends on it
    }
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

// ---------------------------------------------------------------- router

// Security headers for /api responses (worker.mjs applies them on top of the
// API's own headers; pages get theirs from the assets path below).
export function applySecurityHeaders(headers) {
  if (!headers.has("x-content-type-options")) headers.set("x-content-type-options", "nosniff");
  if (!headers.has("referrer-policy")) headers.set("referrer-policy", "strict-origin-when-cross-origin");
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;

  if (path === "/api/_site/events") {
    if (method !== "POST") return json({ error: "method_not_allowed" }, 405);
    return recordEvents(request, env);
  }

  if (path === "/api/contact" && method === "POST") return contact(request, env);

  if (path === "/api/auth/config" && method === "GET") {
    return json({ sign_in_ready: signInReady(env) });
  }

  if (path === "/api/auth/google/start" && method === "GET") {
    const wantsHtml = (request.headers.get("accept") || "").includes("text/html");
    if (!signInReady(env)) {
      return wantsHtml
        ? redirect(`${url.origin}/?sign-in=unavailable`)
        : json({ error: "sign_in_not_configured" }, 409);
    }
    const state = await signValue(env, `s:${Math.floor(Date.now() / 1000)}`);
    const auth = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      response_type: "code",
      scope: "openid email profile",
      state,
    });
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${auth}`, 302);
  }

  if (path === "/api/auth/google/callback" && method === "GET") {
    if (!signInReady(env)) return json({ error: "sign_in_not_configured" }, 409);
    return googleCallback(request, env);
  }

  if (path === "/api/recordings/download" && method === "POST") {
    if (request.headers.get("origin") !== url.origin) return json({ error: "origin" }, 403);
    const user = await getUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    const plan = await planFor(env, user.subject);
    const limit = PLANS.find(p => p.id === plan)?.downloadable_recordings_per_month;
    if (!limit) return json({ error: "premium_required" }, 403);
    const usage = await env.DB.prepare(`INSERT INTO recording_downloads (subject, month, used) VALUES (?, ?, 1)
      ON CONFLICT(subject, month) DO UPDATE SET used = used + 1 WHERE used < ? RETURNING used`)
      .bind(user.subject, currentPeriod(), limit).first();
    return usage ? json({ allowed: true, remaining: limit - usage.used }) : json({ error: "monthly_limit" }, 429);
  }

  if (path === "/api/pay/plan" && method === "GET") {
    const user = await getUser(request, env);
    const plan = await planFor(env, user?.subject);
    const limits = PLANS.find((p) => p.id === plan);
    return json({
      paid: plan !== "free",
      plan,
      plans: PLANS,
      limits: { saved_sessions_per_month: limits.saved_sessions_per_month, downloadable_recordings_per_month: limits.downloadable_recordings_per_month, synced_devices: limits.synced_devices, uses_per_month: limits.uses_per_month },
    });
  }

  if (path === "/api/pay/checkout" && method === "GET") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    if (!paymentKeysBound(env)) return json({ error: "payments_not_connected" }, 503);
    const tier = url.searchParams.get("plan") === "premium-annual" ? "premium-annual" : "premium";
    const priceId = tier === "premium-annual"
      ? env.PAYMENT_PRICE_PREMIUM_ANNUAL || env.STRIPE_PRICE_PREMIUM_ANNUAL
      : env.PAYMENT_PRICE_PREMIUM_MONTHLY || env.STRIPE_PRICE_PREMIUM_MONTHLY;
    if (!priceId) return json({ error: "payments_not_connected" }, 503);
    const origin = url.origin;
    const created = await stripeApi(env, "checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": 1,
      client_reference_id: user.subject,
      "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID || "",
      "metadata[shipsite_tier_id]": tier,
      success_url: `${origin}/api/pay/return?status=success`,
      cancel_url: `${origin}/pricing/?checkout=cancelled`,
    });
    if (!created.ok) return json({ error: "checkout_failed", detail: created.data?.error?.message || "unknown" }, 502);
    return redirect(created.data.url, 303);
  }

  if (path === "/api/pay/return" && method === "GET") {
    return redirect(`${url.origin}/pricing/?checkout=return`);
  }

  if (path === "/api/pay/portal" && method === "GET") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    if (!paymentKeysBound(env)) return json({ error: "payments_not_connected" }, 503);
    const created = await stripeApi(env, "billing_portal/sessions", {
      customer: user.subject,
      return_url: `${url.origin}/pricing/`,
    });
    if (!created.ok) return json({ error: "portal_failed" }, 502);
    return redirect(created.data.url, 303);
  }

  if (path === "/api/pay/webhook" && method === "POST") {
    return stripeWebhook(request, env);
  }

  if (path === "/api/pay/status" && method === "GET") {
    return json({ keysBound: paymentKeysBound(env), mode: paymentMode(env), project: env.SHIPSITE_PROJECT_ID || null });
  }

  if (path === "/api/sessions") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    if (method === "GET") return sessionsList(request, env, user);
    if (method === "POST") return sessionsCreate(request, env, user);
    return json({ error: "method_not_allowed" }, 405);
  }

  const sessionDelete = /^\/api\/sessions\/([^/]+)$/.exec(path);
  if (sessionDelete && method === "DELETE") {
    const user = await getUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    const removed = await env.DB.prepare("DELETE FROM saved_sessions WHERE id = ? AND user_subject = ?")
      .bind(decodeURIComponent(sessionDelete[1]), user.subject).run();
    if (!removed.meta.changes) return json({ error: "not_found" }, 404);
    return json({ deleted: true });
  }

  return json({ error: "not_found" }, 404);
}
