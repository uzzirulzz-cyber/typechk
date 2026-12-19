import { createServer } from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import { getExpressApp } from './server.ts';

let expressHandlerPromise: Promise<any> | null = null;

async function getExpressHandler(env: any) {
  if (!expressHandlerPromise) {
    expressHandlerPromise = (async () => {
      const app = await getExpressApp(env);
      const server = createServer(app as any);
      return httpServerHandler(server);
    })();
  }
  return expressHandlerPromise;
}
const ACCESS_COOKIE = 'playbeat_access';
const SESSION_SECONDS = 8 * 60 * 60;
const encoder = new TextEncoder();

function safeNext(value: FormDataEntryValue | string | null): string {
  const candidate = String(value || '/');
  const target = new URL(candidate, 'https://playbeat.local');
  if (target.origin !== 'https://playbeat.local') return '/';
  return `${target.pathname}${target.search}${target.hash}`;
}

function equalStrings(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) {
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return difference === 0;
}

async function sign(value: string, pin: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function createSession(pin: string): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return `${expires}.${await sign(String(expires), pin)}`;
}

async function hasValidSession(request: Request, pin: string): Promise<boolean> {
  const cookie = (request.headers.get('Cookie') || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ACCESS_COOKIE}=`));
  if (!cookie) return false;

  const [expires, providedSignature, ...rest] = cookie.slice(ACCESS_COOKIE.length + 1).split('.');
  if (!expires || !providedSignature || rest.length > 0) return false;
  if (!Number.isFinite(Number(expires)) || Number(expires) <= Math.floor(Date.now() / 1000)) return false;
  const expectedSignature = await sign(expires, pin);
  return equalStrings(providedSignature, expectedSignature);
}

function sessionCookie(value: string, maxAge = SESSION_SECONDS): string {
  return `${ACCESS_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function htmlResponse(body: string, status = 200, headers: HeadersInit = {}): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      ...headers,
    },
  });
}

function loginPage(next: string, error = '', status = 200): Response {
  const escapedNext = next.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escapedError = error.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return htmlResponse(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#030912">
  <meta name="robots" content="noindex,nofollow">
  <title>PlayBeat Digital · Enterprise Access</title>
  <style>
    :root {
      --bg: #030912;
      --panel: #071322;
      --panel-deep: #030a14;
      --line: rgba(125, 211, 252, .16);
      --text: #f3f9ff;
      --muted: #96aabc;
      --cyan: #67e8f9;
      --blue: #38bdf8;
      --violet: #a78bfa;
    }
    * { box-sizing: border-box; }
    html { min-height: 100%; background: var(--bg); }
    body {
      min-width: 320px;
      min-height: 100vh;
      min-height: 100svh;
      margin: 0;
      padding: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow-x: hidden;
      color: var(--text);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background:
        radial-gradient(70vw 60vw at 86% 8%, rgba(56, 189, 248, .12), transparent 62%),
        radial-gradient(52vw 50vw at 4% 86%, rgba(167, 139, 250, .1), transparent 62%),
        var(--bg);
    }
    body::before {
      content: "";
      position: fixed;
      inset: 0;
      pointer-events: none;
      opacity: .38;
      background-image:
        linear-gradient(rgba(148, 163, 184, .08) 1px, transparent 1px),
        linear-gradient(90deg, rgba(148, 163, 184, .08) 1px, transparent 1px);
      background-size: 44px 44px;
      -webkit-mask-image: linear-gradient(to bottom, black, transparent 88%);
      mask-image: linear-gradient(to bottom, black, transparent 88%);
    }
    .page {
      position: relative;
      z-index: 1;
      width: min(1140px, 100%);
      margin: auto;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      margin: 0 4px 14px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .mark {
      width: 42px;
      height: 42px;
      display: grid;
      place-items: center;
      flex: 0 0 auto;
      color: #03101d;
      background: linear-gradient(145deg, #a5f3fc, #67e8f9 54%, #38bdf8);
      border-radius: 12px;
      box-shadow: 0 10px 34px rgba(56, 189, 248, .26), inset 0 1px rgba(255,255,255,.55);
    }
    .brand strong { display: block; font-size: 16px; line-height: 1.1; letter-spacing: .02em; }
    .brand span { display: block; margin-top: 4px; color: #8fa4b8; font-size: 10px; font-weight: 650; letter-spacing: .16em; text-transform: uppercase; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 34px;
      padding: 0 12px;
      color: #c8d9e8;
      font-size: 10px;
      font-weight: 750;
      letter-spacing: .12em;
      text-transform: uppercase;
      white-space: nowrap;
      border: 1px solid rgba(103, 232, 249, .22);
      border-radius: 999px;
      background: rgba(8, 20, 36, .72);
      backdrop-filter: blur(12px);
    }
    .pill i { width: 6px; height: 6px; border-radius: 50%; background: var(--cyan); box-shadow: 0 0 10px var(--cyan); }
    .workbench {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1.06fr) minmax(360px, .94fr);
      min-height: 650px;
      overflow: hidden;
      border: 1px solid rgba(147, 225, 254, .2);
      border-radius: 24px;
      box-shadow: 0 40px 120px rgba(0, 0, 0, .52), inset 0 1px rgba(255,255,255,.06);
      background: var(--panel-deep);
    }
    .aside {
      position: relative;
      display: flex;
      flex-direction: column;
      min-width: 0;
      padding: 38px 38px 30px;
      overflow: hidden;
      background:
        radial-gradient(110% 80% at 105% -5%, rgba(34, 211, 238, .18), transparent 45%),
        radial-gradient(80% 70% at 0% 100%, rgba(99, 102, 241, .12), transparent 60%),
        linear-gradient(155deg, #0b1d36 0%, #071322 54%, #040b15 100%);
    }
    .aside::before {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image:
        linear-gradient(rgba(125, 211, 252, .065) 1px, transparent 1px),
        linear-gradient(90deg, rgba(125, 211, 252, .065) 1px, transparent 1px);
      background-size: 32px 32px;
      -webkit-mask-image: linear-gradient(to bottom, black, transparent 82%);
      mask-image: linear-gradient(to bottom, black, transparent 82%);
    }
    .aside::after {
      content: "";
      position: absolute;
      top: -145px;
      right: -125px;
      width: 340px;
      height: 340px;
      border: 1px solid rgba(103, 232, 249, .18);
      border-radius: 50%;
      box-shadow: 0 0 0 42px rgba(103, 232, 249, .035), 0 0 0 96px rgba(103, 232, 249, .025);
      pointer-events: none;
    }
    .eyebrow {
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      color: #8fc7d8;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: .18em;
      text-transform: uppercase;
    }
    .eyebrow::before {
      content: "";
      width: 28px;
      height: 1px;
      background: linear-gradient(90deg, transparent, var(--cyan));
    }
    .intro-copy { position: relative; z-index: 1; margin-top: 36px; }
    .intro-copy h1 {
      max-width: 12ch;
      margin: 0 0 18px;
      font-size: clamp(40px, 4.5vw, 66px);
      font-weight: 750;
      line-height: .94;
      letter-spacing: -.055em;
    }
    .intro-copy h1 span { color: var(--cyan); }
    .lede {
      max-width: 35rem;
      margin: 0;
      color: #a9bacb;
      font-size: 14px;
      line-height: 1.65;
    }
    .feature-list { display: grid; gap: 13px; margin: 24px 0 26px; }
    .feature { display: flex; align-items: flex-start; gap: 11px; }
    .feature-icon {
      width: 30px;
      height: 30px;
      display: grid;
      place-items: center;
      flex: 0 0 auto;
      color: #9ee8f4;
      border: 1px solid rgba(103, 232, 249, .2);
      border-radius: 8px;
      background: rgba(103, 232, 249, .06);
    }
    .feature strong { display: block; font-size: 12px; line-height: 1.35; }
    .feature span { display: block; margin-top: 3px; color: #8196aa; font-size: 11px; line-height: 1.45; }
    .insight {
      position: relative;
      z-index: 1;
      margin-top: auto;
      padding: 13px;
      border: 1px solid rgba(125, 211, 252, .15);
      border-radius: 14px;
      background: rgba(2, 10, 22, .52);
      box-shadow: inset 0 1px rgba(255,255,255,.035);
      backdrop-filter: blur(10px);
    }
    .insight-head, .insight-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .insight-head { color: #8399ae; font-size: 9px; font-weight: 750; letter-spacing: .12em; text-transform: uppercase; }
    .insight-live { display: inline-flex; align-items: center; gap: 6px; color: #7ee7d7; white-space: nowrap; }
    .insight-live i { width: 5px; height: 5px; border-radius: 50%; background: #5eead4; box-shadow: 0 0 8px #5eead4; animation: signal-pulse 2.4s ease-in-out infinite; }
    .spark { display: block; width: 100%; height: 72px; margin: 10px 0 7px; overflow: visible; }
    .spark .area { fill: url(#spark-fill); }
    .spark .line { fill: none; stroke: #67e8f9; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; filter: drop-shadow(0 0 5px rgba(103, 232, 249, .25)); }
    .insight-foot { color: #6f8296; font-size: 9px; letter-spacing: .06em; text-transform: uppercase; }
    .access {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-width: 0;
      padding: 38px 40px 30px;
      background:
        radial-gradient(120% 80% at 100% 0%, rgba(56, 189, 248, .08), transparent 46%),
        linear-gradient(180deg, #08172a, #050d19);
      border-left: 1px solid rgba(125, 211, 252, .13);
    }
    .access::before {
      content: "";
      position: absolute;
      top: 22%;
      bottom: 22%;
      left: -1px;
      width: 1px;
      background: linear-gradient(transparent, rgba(103, 232, 249, .38), transparent);
    }
    .access-form { width: 100%; max-width: 380px; margin: 0 auto; }
    .access-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
    .form-eyebrow { margin: 0 0 7px; color: var(--cyan); font-size: 9px; font-weight: 850; letter-spacing: .18em; text-transform: uppercase; }
    .access-form h2 { margin: 0; font-size: 28px; line-height: 1.1; letter-spacing: -.035em; }
    .form-sub { margin: 9px 0 23px; color: #91a5b8; font-size: 12.5px; line-height: 1.55; }
    .restricted {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
      padding: 6px 9px;
      color: #b9c9d7;
      font-size: 8px;
      font-weight: 800;
      letter-spacing: .1em;
      text-transform: uppercase;
      white-space: nowrap;
      border: 1px solid rgba(148, 163, 184, .24);
      border-radius: 999px;
      background: rgba(148, 163, 184, .06);
    }
    .restricted i { width: 5px; height: 5px; border-radius: 50%; background: #f59e0b; }
    .error {
      margin: 0 0 16px;
      padding: 11px 12px;
      color: #fecdd3;
      font-size: 12px;
      line-height: 1.45;
      border-left: 3px solid #fb7185;
      border-radius: 0 6px 6px 0;
      background: rgba(251, 113, 133, .08);
    }
    .form-label { display: block; margin-bottom: 9px; color: #c4d2df; font-size: 11px; font-weight: 750; letter-spacing: .04em; }
    .pin-wrap { position: relative; display: flex; align-items: center; }
    .pin-wrap svg { position: absolute; left: 16px; color: #67839b; pointer-events: none; }
    .pin-wrap input {
      width: 100%;
      height: 58px;
      padding: 0 16px 0 46px;
      border: 1px solid rgba(125, 211, 252, .26);
      border-radius: 9px;
      outline: none;
      color: #fff;
      background: #030a14;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 20px;
      font-weight: 650;
      letter-spacing: .34em;
      transition: border-color .18s ease, box-shadow .18s ease, background .18s ease;
    }
    .pin-wrap input::placeholder { color: #4d6276; letter-spacing: .34em; }
    .pin-wrap input:hover { border-color: rgba(125, 211, 252, .4); }
    .pin-wrap input:focus { border-color: var(--cyan); background: #04101e; box-shadow: 0 0 0 3px rgba(103, 232, 249, .14); }
    .form-actions { margin-top: 14px; }
    .form-actions button {
      width: 100%;
      height: 52px;
      border: 0;
      border-radius: 9px;
      outline: none;
      color: #03101d;
      background: linear-gradient(180deg, #b8fbff, #67e8f9 62%, #38bdf8);
      box-shadow: 0 14px 38px rgba(56, 189, 248, .2);
      font-size: 13px;
      font-weight: 850;
      letter-spacing: .015em;
      cursor: pointer;
      transition: filter .18s ease, transform .18s ease, box-shadow .18s ease;
    }
    .form-actions button:hover { filter: brightness(1.05); transform: translateY(-1px); box-shadow: 0 18px 44px rgba(56, 189, 248, .27); }
    .form-actions button:active { transform: translateY(0); }
    .form-actions button:focus-visible, .pin-wrap input:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
    .button-note { display: flex; align-items: center; justify-content: center; gap: 7px; margin-top: 11px; color: #7f92a6; font-size: 10px; }
    .button-note i { width: 5px; height: 5px; border-radius: 50%; background: #5eead4; }
    .admin-hint { margin: 21px 0 0; color: #6c7f93; font-size: 10.5px; line-height: 1.5; }
    .access-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      width: 100%;
      max-width: 380px;
      margin: 28px auto 0;
      padding-top: 17px;
      border-top: 1px solid rgba(125, 211, 252, .12);
      color: #6f8296;
      font-size: 9px;
      font-weight: 650;
      letter-spacing: .08em;
      text-transform: uppercase;
    }
    .access-foot span { display: inline-flex; align-items: center; gap: 7px; }
    .access-foot svg { color: #5d758b; }
    .page-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      margin: 16px 5px 0;
      color: #5f7184;
      font-size: 10px;
      letter-spacing: .035em;
    }
    @keyframes signal-pulse { 0%, 100% { opacity: .45; } 50% { opacity: 1; } }
    @media (max-width: 920px) {
      .workbench { grid-template-columns: 1fr; min-height: 0; border-radius: 20px; }
      .aside { display: none; }
      .access { padding: 36px 32px 28px; }
      .access::before { display: none; }
      .page-footer { margin-inline: 4px; }
    }
    @media (max-width: 560px) {
      body { padding: 12px; }
      .topbar { margin: 0 2px 10px; }
      .pill { min-height: 31px; padding: 0 10px; }
      .pill span { display: none; }
      .mark { width: 38px; height: 38px; border-radius: 10px; }
      .access { padding: 30px 22px 24px; }
      .access-form h2 { font-size: 25px; }
      .form-sub { font-size: 12px; }
      .access-foot { margin-top: 24px; font-size: 8px; }
      .page-footer { align-items: flex-start; flex-direction: column; gap: 5px; margin: 12px 2px 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header class="topbar">
      <div class="brand">
        <div class="mark" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M4 3.5 21 12 4 20.5Z"/></svg>
        </div>
        <div><strong>PLAYBEAT DIGITAL</strong><span>Global Ecosystem</span></div>
      </div>
      <div class="pill"><i aria-hidden="true"></i><span>Enterprise access</span></div>
    </header>

    <section class="workbench" aria-label="Private workspace sign in">
      <div class="aside">
        <p class="eyebrow">Private enterprise suite</p>
        <div class="intro-copy">
          <h1>Commercial intelligence.<br><span>Enterprise control.</span></h1>
          <p class="lede">PlayBeat Digital brings markets, customers, campaigns, and operations into one private command center for teams that execute at speed.</p>
          <div class="feature-list">
            <div class="feature">
              <span class="feature-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m4 17 5-4 4 2 6-8"/><path d="M15 7h4v4"/></svg>
              </span>
              <span><strong>Unified command</strong>Markets, leads, campaigns, and service workflows in one view.</span>
            </div>
            <div class="feature">
              <span class="feature-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m12 3 8 4v6c0 4-3.5 6.7-8 8-4.5-1.3-8-4-8-8V7Z"/><path d="m9 12 2 2 4-4"/></svg>
              </span>
              <span><strong>Restricted operator access</strong>A six-digit workspace PIN and an encrypted, device-bound session.</span>
            </div>
          </div>
        </div>

        <div class="insight" aria-hidden="true">
          <div class="insight-head">
            <span>Market & operational intelligence</span>
            <span class="insight-live"><i></i>Integrated</span>
          </div>
          <svg class="spark" viewBox="0 0 300 70" preserveAspectRatio="none">
            <defs>
              <linearGradient id="spark-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stop-color="#67e8f9" stop-opacity=".27"/>
                <stop offset="1" stop-color="#67e8f9" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <path class="area" d="M0 54 28 48 54 51 82 38 111 42 140 29 168 34 197 20 226 26 255 14 300 8v62Z"/>
            <path class="line" d="M0 54 28 48 54 51 82 38 111 42 140 29 168 34 197 20 226 26 255 14 300 8"/>
          </svg>
          <div class="insight-foot"><span>Exchange · Leads · CRM</span><span>One private workspace</span></div>
        </div>
      </div>

      <div class="access">
        <form class="access-form" method="post" action="/pin">
          <div class="access-head">
            <div>
              <p class="form-eyebrow">Secure access</p>
              <h2>Welcome back</h2>
            </div>
            <span class="restricted"><i aria-hidden="true"></i>Restricted</span>
          </div>
          <p class="form-sub">Enter your six-digit operator PIN to unlock the workspace.</p>
          ${escapedError ? `<div class="error" role="alert">${escapedError}</div>` : ''}
          <label class="form-label" for="pin">Operator PIN</label>
          <div class="pin-wrap">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
            <input id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="current-password" required autofocus title="Enter six digits">
          </div>
          <div class="form-actions">
            <button type="submit">Unlock workspace</button>
          </div>
          <p class="button-note"><i aria-hidden="true"></i>Protected workspace access</p>
          <p class="admin-hint">Need access? Contact your PlayBeat administrator.</p>
          <div class="access-foot">
            <span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6Z"/></svg>Encrypted session</span>
            <span>8-hour duration</span>
          </div>
          <input type="hidden" name="next" value="${escapedNext}">
        </form>
      </div>
    </section>

    <footer class="page-footer">
      <span>© 2026 PlayBeat Digital</span>
      <span>Enterprise operations · Authorized use only</span>
    </footer>
  </main>
</body>
</html>`, status);
}

export default {
  async fetch(request: Request, env: CloudflareWorkerEnvironment, ctx: CloudflareExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (!env.PLAYBEAT_PIN) {
      return new Response('PIN protection is not configured.', { status: 503 });
    }

    if (url.pathname === '/pin') {
      if (request.method === 'GET') return loginPage(safeNext(url.searchParams.get('next')));
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

      const form = await request.formData();
      const next = safeNext(form.get('next'));
      const suppliedPin = String(form.get('pin') || '').trim();
      if (!equalStrings(suppliedPin, env.PLAYBEAT_PIN)) {
        return loginPage(next, 'That PIN is not correct. Try again.', 401);
      }
      return new Response(null, {
        status: 303,
        headers: {
          Location: next,
          'Set-Cookie': sessionCookie(await createSession(env.PLAYBEAT_PIN)),
          'Cache-Control': 'no-store',
        },
      });
    }

    if (url.pathname === '/logout' && request.method === 'POST') {
      return new Response(null, {
        status: 303,
        headers: {
          Location: '/pin',
          'Set-Cookie': sessionCookie('', 0),
          'Cache-Control': 'no-store',
        },
      });
    }

    const handler = await getExpressHandler(env);
    if (['/auth/callback', '/auth/callback/', '/api/callback', '/api/callbacl'].includes(url.pathname)) {
      return handler.fetch(request, env, ctx);
    }

    // Machine-to-machine sales-agent access: a valid Bearer ADMIN_TOKEN bypasses the
    // browser-session gate for /api/sales/*. The Express layer re-validates the token.
    if (url.pathname.startsWith('/api/sales/') && env.ADMIN_TOKEN) {
      const authorization = request.headers.get('Authorization') || '';
      const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
      if (bearer && equalStrings(bearer, env.ADMIN_TOKEN)) {
        return handler.fetch(request, env, ctx);
      }
    }

    if (!(await hasValidSession(request, env.PLAYBEAT_PIN))) {
      if (url.pathname.startsWith('/api/') || request.method !== 'GET') {
        return Response.json({ error: 'Authentication required.' }, { status: 401 });
      }
      const loginUrl = new URL('/pin', url.origin);
      loginUrl.searchParams.set('next', `${url.pathname}${url.search}`);
      return Response.redirect(loginUrl.toString(), 302);
    }

    if (url.pathname.startsWith('/api/')) return handler.fetch(request, env, ctx);

    const response = await env.ASSETS.fetch(request);
    if (response.headers.get('Content-Type')?.includes('text/html')) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'private, no-cache');
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      headers.set('X-Frame-Options', 'DENY');
      return new Response(response.body, { status: response.status, headers });
    }
    return response;
  },
};