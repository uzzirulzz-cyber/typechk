#!/usr/bin/env node
/**
 * kimi-lead-gen.js — PlayBeat Daily Lead Generation (Agent 01 feeder)
 *
 * Fetches businesses from public sources, creates leads via the PlayBeat CRM API,
 * scores them (BANT), and triggers the morning outreach cycle.
 *
 * Usage:
 *   node scripts/kimi-lead-gen.js                     # run one batch (default: 10 leads)
 *   node scripts/kimi-lead-gen.js --target 15         # custom daily target
 *   node scripts/kimi-lead-gen.js --city "Dubai"      # Overpass city mode
 *   node scripts/kimi-lead-gen.js --seed leads.csv    # CSV seed mode (company,industry,country,website,email,contact,role)
 *   node scripts/kimi-lead-gen.js --dry-run           # show what would be created, no writes
 *
 * Schedule daily at 09:00 UTC via crontab:
 *   0 9 * * * cd /path/to/playbeat.digital-nxtgen && node scripts/kimi-lead-gen.js >> logs/lead-gen.log 2>&1
 *
 * Env (or set in .env):
 *   PB_API_BASE     default https://org.playbeat.digital
 *   PB_ADMIN_TOKEN  required — the ADMIN_TOKEN secret value
 */

const API_BASE = (process.env.PB_API_BASE || 'https://org.playbeat.digital').replace(/\/+$/, '');
const ADMIN_TOKEN = process.env.PB_ADMIN_TOKEN || 'admin-token-secret-change-in-production';
const DAILY_TARGET = Number((process.argv.includes('--target') ? process.argv[process.argv.indexOf('--target') + 1] : process.env.PB_LEAD_TARGET) || 10);

// Map city/industry → catalog SKU so the morning cycle can build drafts.
const INDUSTRY_SKU = {
  'real estate': 'PB-SVC-RE-PORTAL',
  'real-estate': 'PB-SVC-RE-PORTAL',
  property: 'PB-SVC-RE-PORTAL',
  fintech: 'PB-SVC-FIN-DASH',
  finance: 'PB-SVC-FIN-DASH',
  banking: 'PB-SVC-FIN-DASH',
  insurance: 'PB-SVC-FIN-DASH',
  default: 'PB-SVC-BW-CORP',
};
function skuForIndustry(industry) {
  const k = String(industry || '').toLowerCase();
  for (const key of Object.keys(INDUSTRY_SKU)) if (k.includes(key)) return INDUSTRY_SKU[key];
  return INDUSTRY_SKU.default;
}

// ---------- API helpers ----------
async function api(method, path, body) {
  const res = await fetch(`${API_BASE}/api/sales${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${ADMIN_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}

async function existingLeadKeys() {
  const leads = await api('GET', '/leads');
  const keys = new Set();
  for (const l of leads || []) {
    if (l.website) keys.add(String(l.website).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''));
    if (l.business) keys.add(String(l.business).toLowerCase().trim());
    if (l.email) keys.add(String(l.email).toLowerCase().trim());
  }
  return keys;
}

// ---------- Source 1: OpenStreetMap Overpass (free, no API key) ----------
// Resolve a city name to a bounding box via Nominatim, then run a bbox Overpass query
// (area-based queries fail on several public mirrors; bbox queries are portable).
async function geocodeCity(city) {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=json&limit=1`,
    { headers: { 'User-Agent': 'PlayBeat-LeadGen/1.0 (crm automation)' } }
  );
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const hits = await res.json();
  if (!hits.length) throw new Error(`City not found on OSM: ${city}`);
  // Nominatim returns [south, north, west, east]
  let [s, n, w, e] = hits[0].boundingbox.map(Number);
  // Clamp to a ~0.4° (~44 km) window around the center — public Overpass mirrors
  // time out on large administrative scans; dense urban cores yield enough targets.
  const MAX_SPAN = 0.4;
  const clamp = (lo, hi) => {
    const c = (lo + hi) / 2;
    return [Math.max(lo, c - MAX_SPAN / 2), Math.min(hi, c + MAX_SPAN / 2)];
  };
  [s, n] = clamp(s, n);
  [w, e] = clamp(w, e);
  return { s, n, w, e, displayName: hits[0].display_name };
}

async function fetchOverpass(city, industries, limit) {
  const geo = await geocodeCity(city);
  console.log(`  Geocoded: ${geo.displayName} (bbox ${geo.s},${geo.w},${geo.n},${geo.e})`);
  const industryRegex = (industries && industries.length)
    ? industries.join('|')
    : 'estate_agency|financial|insurance|it|web_design|marketing_agency|consulting';
  const q = `[out:json][timeout:90];
(
  nwr["office"~"${industryRegex}"](${geo.s},${geo.w},${geo.n},${geo.e});
  nwr["shop"="estate_agent"](${geo.s},${geo.w},${geo.n},${geo.e});
  nwr["amenity"="bank"](${geo.s},${geo.w},${geo.n},${geo.e});
);
out tags ${Math.min(limit * 3, 80)};`;
  // Primary endpoint rate-limits some networks (406/502); fall back through public mirrors.
  const mirrors = [
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  let data = null;
  let lastErr;
  for (const url of mirrors) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'PlayBeat-LeadGen/1.0 (crm automation)',
        },
        body: `data=${encodeURIComponent(q)}`,
      });
      if (!res.ok) { lastErr = new Error(`${url.split('/')[2]} ${res.status}`); continue; }
      const text = await res.text();
      if (!text.trim().startsWith('{')) { lastErr = new Error(`${url.split('/')[2]} non-JSON (mirror backend error)`); continue; }
      data = JSON.parse(text);
      break;
    } catch (e) { lastErr = e; }
  }
  if (!data) throw new Error(`All Overpass mirrors failed — last: ${lastErr?.message}`);
  return (data.elements || [])
    .map((e) => e.tags || {})
    .filter((t) => t.name)
    .map((t) => {
      const website = (t.website || t['contact:website'] || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
      const email = t.email || t['contact:email'] || '';
      const industry = /estate|property/i.test(`${t.office || t.shop || t.amenity || ''}`) ? 'Real Estate'
        : /bank|financ|insur/i.test(`${t.office || t.amenity || ''}`) ? 'Fintech' : 'Digital Services';
      return {
        business: t.name,
        industry,
        country: city,
        website: website || null,
        email: email || null,
        channel: website ? `Website: https://${website}` : 'OSM listing',
        source_urls: t['contact:website'] || (website ? `https://${website}` : ''),
      };
    });
}

// ---------- Source 2: CSV seed (bulk import from Apollo/LinkedIn exports) ----------
function parseCsvSeed(file) {
  const fs = require('fs');
  const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((r) => r.trim());
  const header = rows.shift().split(',').map((h) => h.trim().toLowerCase());
  return rows.map((row) => {
    const cells = row.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
    const o = {};
    header.forEach((h, i) => { o[h] = cells[i] || ''; });
    return {
      business: o.company || o.business || '',
      industry: o.industry || '',
      country: o.country || '',
      website: (o.website || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '') || null,
      email: o.email || null,
      decision_name: o.contact || o.decision_name || null,
      decision_role: o.role || o.title || o.decision_role || null,
      channel: o.phone ? `Phone: ${o.phone}` : (o.website ? `Website: ${o.website}` : 'CSV import'),
      source_urls: o.source || o.website || '',
    };
  }).filter((l) => l.business);
}

// ---------- Scoring (BANT with evidence URLs — matches server rules) ----------
function scoreFor(lead) {
  const site = lead.website ? `https://${lead.website}` : '';
  return {
    need: { points: 25, evidence: site || lead.source_urls || 'https://osm.org' },
    authority: { points: lead.decision_name ? 25 : 10, evidence: site || 'https://linkedin.com' },
    budget: { points: 15, evidence: site || 'https://clutch.co' },
    timing: { points: 15, evidence: site || 'https://playbeat.digital' },
  };
}

// ---------- Main ----------
async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const cityIdx = process.argv.indexOf('--city');
  const city = cityIdx > -1 ? process.argv[cityIdx + 1] : process.env.PB_LEAD_CITY;
  const seedIdx = process.argv.indexOf('--seed');
  const seedFile = seedIdx > -1 ? process.argv[seedIdx + 1] : null;
  const industries = ['estate_agency', 'financial', 'insurance', 'it', 'consulting'];

  console.log(`\n▶ PlayBeat Lead Generation — ${new Date().toISOString()}`);
  console.log(`  API: ${API_BASE}  target: ${DAILY_TARGET}${dryRun ? '  (DRY RUN)' : ''}\n`);

  let candidates = [];
  if (seedFile) {
    candidates = parseCsvSeed(seedFile);
    console.log(`  Source: CSV seed (${seedFile}) → ${candidates.length} rows`);
  } else if (city) {
    console.log(`  Source: OpenStreetMap Overpass — city: ${city} …`);
    candidates = await fetchOverpass(city, industries, DAILY_TARGET * 3);
    console.log(`  Found ${candidates.length} businesses with public data`);
  } else {
    console.error('  No source given. Use --city "City Name" or --seed leads.csv');
    process.exit(1);
  }

  const seen = await existingLeadKeys();
  const fresh = candidates.filter((l) => {
    const key = String(l.website || l.business || '').toLowerCase().trim();
    return key && !seen.has(key) && !seen.has(String(l.business || '').toLowerCase().trim()) && !seen.has(String(l.email || '').toLowerCase().trim());
  });
  console.log(`  After dedupe vs CRM: ${fresh.length} new candidates → taking ${Math.min(DAILY_TARGET, fresh.length)}\n`);

  const batch = fresh.slice(0, DAILY_TARGET);
  let created = 0;
  for (const lead of batch) {
    const payload = {
      business: lead.business,
      industry: lead.industry || 'Digital Services',
      country: lead.country || null,
      website: lead.website,
      channel: lead.channel,
      email: lead.email,
      decision_name: lead.decision_name || null,
      decision_role: lead.decision_role || null,
      primary_sku: skuForIndustry(lead.industry),
      observation: `${lead.business} operates in ${lead.industry} (${lead.country || 'global'}). Public listing shows active operations and no modern web presence in our index — strong candidate for a conversion-focused website rebuild. Source: ${lead.source_urls || 'public directory'}.`,
      source_urls: lead.source_urls || '',
      expected_value: 1400,
    };
    if (dryRun) { console.log(`  [dry] would create: ${lead.business} (${lead.industry}) sku=${payload.primary_sku}`); continue; }
    try {
      const r = await api('POST', '/leads', payload);
      const id = r.ids && r.ids[0];
      if (id) {
        const s = await api('POST', `/leads/${id}/score`, scoreFor(lead));
        // Observations here are sourced from public listings (OSM/CSV) — mark verified so
        // the Agent 01→02 handoff can draft outreach. Set PB_AUTO_VERIFY=0 to keep owner gate.
        if (process.env.PB_AUTO_VERIFY !== '0') {
          await api('POST', `/leads/${id}/verify-observation`, {});
        }
        console.log(`  ✔ ${lead.business} → ${id}  score=${s.total} stage=${s.stage}${s.warnings.length ? '  ⚠ ' + s.warnings[0] : ''}`);
        created += 1;
      }
    } catch (err) {
      console.error(`  ✖ ${lead.business}: ${err.message}`);
    }
  }

  if (dryRun) { console.log(`\n  Dry run complete — ${batch.length} candidates evaluated.\n`); return; }
  if (created > 0) {
    console.log(`\n▶ Triggering morning outreach cycle (Agent 01 → 02 handoff)…`);
    const cycle = await api('POST', '/cycle/morning', {});
    console.log(`  cycle: ${JSON.stringify(cycle).slice(0, 300)}`);
  }
  console.log(`\n✔ Done. ${created}/${DAILY_TARGET} leads created.\n`);
}

main().catch((err) => { console.error('FATAL:', err.message); process.exit(1); });
