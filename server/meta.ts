import crypto from 'node:crypto';
import type {
  CloudflareWhatsAppStatus,
  MetaCapiDispatchResult,
  MetaDeclaredAsset,
  MetaGraphDiagnosticError,
  MetaOverview,
  MetaVerifiedCatalog,
  MetaVerifiedPage,
  MetaVerifiedWaba,
  MetaWhatsAppSendResult,
} from '../src/types.ts';

const META_GRAPH_VERSION = 'v23.0';
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const SAFE_META_ID_RE = /^[0-9]{5,32}$/;
const SAFE_PHONE_RE = /^[0-9]{7,16}$/;
const ALLOWED_CAPI_EVENTS = new Set([
  'Purchase',
  'Lead',
  'InitiateCheckout',
  'ViewContent',
  'CompleteRegistration',
  'Contact',
]);
const ALLOWED_ACTION_SOURCES = new Set(['website', 'business_messaging', 'system_generated', 'app']);

const ADMIN_DECLARED_ASSETS: Array<Omit<MetaDeclaredAsset, 'verificationStatus' | 'verifiedId'>> = [
  { category: 'Facebook Page', name: 'Playbeat Digital', accessLevel: 'Full access' },
  { category: 'Lead Access', name: 'Playbeat Digital', accessLevel: 'Manage leads' },
  { category: 'Instagram Account', name: 'playbeatdigital0', accessLevel: 'Full access' },
  { category: 'Catalog', name: 'WhatsApp Product Catalog (#1)', accessLevel: 'Full access' },
  { category: 'Catalog', name: 'WhatsApp Product Catalog (#2)', accessLevel: 'Full access' },
  { category: 'App', name: 'Consumer', accessLevel: 'Full access' },
  { category: 'App', name: 'PlaybeatLive', accessLevel: 'Full access' },
  { category: 'App', name: 'MyPlaybeat', accessLevel: 'Full access' },
  { category: 'App', name: 'Playbeat Digital', accessLevel: 'Full access' },
  { category: 'App', name: 'PB WA', accessLevel: 'Full access' },
  { category: 'Pixel', name: 'fd', accessLevel: 'Full access' },
  { category: 'Pixel', name: 'improv', accessLevel: 'Full access' },
  {
    category: 'Pixel',
    name: 'WhatsApp Marketing Message Event Sharing',
    accessLevel: 'Full access',
  },
  { category: 'Pixel', name: 'Consumer', accessLevel: 'Full access' },
  { category: 'WhatsApp Account', name: 'Playbeat Digital', accessLevel: 'Full access' },
  { category: 'WhatsApp Account', name: 'unknown', accessLevel: 'Full access' },
  { category: 'Messaging Account', name: 'Playbeatdigital', accessLevel: 'Full access' },
  { category: 'Messaging Account', name: 'Playbeat Digital', accessLevel: 'Full access' },
  { category: 'Messaging Account', name: 'playbeatarena', accessLevel: 'Full access' },
  {
    category: 'Dataset',
    name: 'WhatsApp Marketing Message Event Sharing',
    accessLevel: 'Full access',
  },
  { category: 'Dataset', name: 'Consumer', accessLevel: 'Full access' },
  { category: 'Dataset', name: 'fd', accessLevel: 'Full access' },
  { category: 'Dataset', name: 'improv', accessLevel: 'Full access' },
  { category: 'Creative Folder', name: 'fggg', accessLevel: 'Full access' },
];

export function getMetaEnvConfig(cfWhatsApp?: CloudflareWhatsAppStatus | null) {
  const accessToken = (process.env['META_ACCESS_TOKEN'] || '').trim();
  const systemUserId = (process.env['META_SYSTEM_USER_ID'] || '61594692800841').trim();
  const businessId = (process.env['META_BUSINESS_ID'] || '').trim();
  const wabaId = (process.env['META_WABA_ID'] || cfWhatsApp?.wabaId || '').trim();
  const waPhoneNumberId = (
    process.env['META_WA_PHONE_NUMBER_ID'] ||
    cfWhatsApp?.waPhoneNumberId ||
    ''
  ).trim();
  const datasetId = (
    process.env['META_DATASET_ID'] ||
    cfWhatsApp?.datasetId ||
    cfWhatsApp?.metaDatasetId ||
    ''
  ).trim();
  const pixelId = (process.env['META_PIXEL_ID'] || '').trim();
  const pageId = (process.env['META_PAGE_ID'] || '').trim();
  const igAccountId = (process.env['META_IG_ACCOUNT_ID'] || '').trim();
  const catalogId = (process.env['META_CATALOG_ID'] || '').trim();

  const sourceParts: string[] = [];
  if (process.env['META_WABA_ID'] || process.env['META_DATASET_ID'] || process.env['META_WA_PHONE_NUMBER_ID']) {
    sourceParts.push('Server Env Secrets');
  }
  if (cfWhatsApp?.wabaId || cfWhatsApp?.waPhoneNumberId || cfWhatsApp?.datasetId || cfWhatsApp?.metaDatasetId) {
    sourceParts.push('Cloudflare KV (pb:meta:config:v1)');
  }
  if (sourceParts.length === 0) {
    sourceParts.push('Pending Server Env / KV IDs');
  }

  return {
    accessToken,
    systemUserId,
    businessId,
    wabaId,
    waPhoneNumberId,
    datasetId,
    pixelId,
    pageId,
    igAccountId,
    catalogId,
    source: sourceParts.join(' + '),
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toLowerCase(), 'utf8').digest('hex');
}

function sha256Prefix(value: string): string {
  return `sha256:${crypto.createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 12)}…`;
}

interface MetaWabaRecord {
  id: string;
  name: string;
  currency?: string;
  account_review_status?: string;
  phone_numbers?: {
    data?: Array<{
      id: string;
      display_phone_number: string;
      verified_name: string;
      quality_rating?: string;
      code_verification_status?: string;
    }>;
  };
}

interface MetaGraphErrorPayload {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
}

async function metaGraphFetch<T>(
  path: string,
  accessToken: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<{ ok: boolean; data?: T; error?: MetaGraphDiagnosticError }> {
  try {
    const res = await fetch(`${META_GRAPH_BASE}${path}`, {
      method: options.method || 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });

    const json = (await res.json().catch(() => ({}))) as T & {
      error?: MetaGraphErrorPayload;
    };

    if (!res.ok || json.error) {
      const err = json.error;
      return {
        ok: false,
        error: {
          endpoint: path.split('?')[0],
          message: err?.message || `Meta Graph API HTTP ${res.status}`,
          type: err?.type || 'GraphException',
          code: typeof err?.code === 'number' ? err.code : res.status,
          subcode: typeof err?.error_subcode === 'number' ? err.error_subcode : null,
          ...(err?.fbtrace_id ? { fbtraceId: err.fbtrace_id } : {}),
        },
      };
    }

    return { ok: true, data: json };
  } catch (err: any) {
    return {
      ok: false,
      error: {
        endpoint: path.split('?')[0],
        message: err?.message || 'Unable to reach graph.facebook.com',
        type: 'NetworkError',
        code: null,
        subcode: null,
      },
    };
  }
}

export async function getMetaOverview(cfWhatsApp?: CloudflareWhatsAppStatus | null): Promise<MetaOverview> {
  const cfg = getMetaEnvConfig(cfWhatsApp);

  const declaredAssets: MetaDeclaredAsset[] = ADMIN_DECLARED_ASSETS.map((item) => ({
    ...item,
    verificationStatus: 'assigned_in_meta',
  }));

  const overview: MetaOverview = {
    verifiedAt: new Date().toISOString(),
    graphApiVersion: META_GRAPH_VERSION,
    tokenConfigured: Boolean(cfg.accessToken),
    tokenHashPrefix: cfg.accessToken ? sha256Prefix(cfg.accessToken) : null,
    systemUser: {
      id: cfg.systemUserId,
      name: 'Admin',
      role: 'Admin access',
      verifiedLive: false,
    },
    configuredIds: {
      wabaId: cfg.wabaId,
      waPhoneNumberId: cfg.waPhoneNumberId,
      datasetId: cfg.datasetId,
      pixelId: cfg.pixelId,
      pageId: cfg.pageId,
      igAccountId: cfg.igAccountId,
      catalogId: cfg.catalogId,
      source: cfg.source,
    },
    graphStatus: cfg.accessToken ? 'error' : 'unconfigured',
    graphError: null,
    permissions: [],
    verifiedPages: [],
    verifiedWabas: [],
    verifiedApps: [],
    verifiedPixels: [],
    verifiedDatasets: [],
    verifiedCreativeFolders: [],
    verifiedLeadAccess: null,
    verifiedCatalogs: [],
    verifiedDataset: null,
    declaredPortfolioAssets: declaredAssets,
  };

  if (!cfg.accessToken) {
    return overview;
  }

  const meRes = await metaGraphFetch<{ id?: string; name?: string }>(
    '/me?fields=id,name',
    cfg.accessToken
  );

  if (!meRes.ok) {
    const err = meRes.error!;
    overview.graphError = err;
    overview.graphStatus =
      err.code === 200 || err.subcode === 5258005 || /blocked/i.test(err.message)
        ? 'blocked'
        : 'error';
    return overview;
  }

  overview.graphStatus = 'verified';
  overview.systemUser.liveId = meRes.data?.id;
  overview.systemUser.liveName = meRes.data?.name;

  const wabaFields =
    'id,name,currency,account_review_status,phone_numbers{id,display_phone_number,verified_name,quality_rating,code_verification_status}';
  const [permRes, pagesRes, wabaRes, configuredWabaRes, catalogsRes, datasetRes, systemUserRes] =
    await Promise.all([
      metaGraphFetch<{ data?: Array<{ permission: string; status: string }> }>(
        '/me/permissions',
        cfg.accessToken
      ),
      metaGraphFetch<{
        data?: Array<{
          id: string;
          name: string;
          category?: string;
          fan_count?: number;
          instagram_business_account?: {
            id: string;
            username: string;
            followers_count?: number;
            media_count?: number;
          };
        }>;
      }>(
        '/me/accounts?fields=id,name,category,fan_count,instagram_business_account{id,username,followers_count,media_count}',
        cfg.accessToken
      ),
      metaGraphFetch<{ data?: MetaWabaRecord[] }>(
        `/me/assigned_whatsapp_business_accounts?fields=${wabaFields}`,
        cfg.accessToken
      ),
      SAFE_META_ID_RE.test(cfg.wabaId)
        ? metaGraphFetch<MetaWabaRecord>(`/${cfg.wabaId}?fields=${wabaFields}`, cfg.accessToken)
        : Promise.resolve(null),
      metaGraphFetch<{
        data?: Array<{ id: string; name: string; product_count?: number }>;
      }>('/me/assigned_product_catalogs?fields=id,name,product_count', cfg.accessToken),
      SAFE_META_ID_RE.test(cfg.datasetId)
        ? metaGraphFetch<{ id: string; name?: string; last_fired_time?: string }>(
            `/${cfg.datasetId}?fields=id,name,last_fired_time`,
            cfg.accessToken
          )
        : Promise.resolve(null),
      SAFE_META_ID_RE.test(cfg.systemUserId)
        ? metaGraphFetch<{ id?: string; name?: string }>(
            `/${cfg.systemUserId}?fields=id,name`,
            cfg.accessToken
          )
        : Promise.resolve(null),
    ]);

  const graphUserId = meRes.data?.id;
  const leadPageId = pagesRes.ok ? pagesRes.data?.data?.[0]?.id : undefined;
  const [
    businessOwnedWabaRes,
    businessClientWabaRes,
    appsRes,
    pixelsRes,
    datasetsRes,
    creativeFoldersRes,
    pageUsersRes,
  ] = await Promise.all([
    SAFE_META_ID_RE.test(cfg.businessId)
      ? metaGraphFetch<{ data?: MetaWabaRecord[] }>(
          `/${cfg.businessId}/owned_whatsapp_business_accounts?fields=${wabaFields}&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
    SAFE_META_ID_RE.test(cfg.businessId)
      ? metaGraphFetch<{ data?: MetaWabaRecord[] }>(
          `/${cfg.businessId}/client_whatsapp_business_accounts?fields=${wabaFields}&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
    SAFE_META_ID_RE.test(cfg.businessId) && graphUserId
      ? metaGraphFetch<{ data?: Array<{ id: string; name: string }> }>(
          `/${graphUserId}/assigned_applications?business=${cfg.businessId}&fields=id,name&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
    SAFE_META_ID_RE.test(cfg.businessId) && graphUserId
      ? metaGraphFetch<{ data?: Array<{ id: string; name: string; tasks?: string[] }> }>(
          `/${graphUserId}/assigned_ads_pixels?business=${cfg.businessId}&fields=id,name,tasks&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
    SAFE_META_ID_RE.test(cfg.businessId) && graphUserId
      ? metaGraphFetch<{ data?: Array<{ id: string; name: string; tasks?: string[] }> }>(
          `/${graphUserId}/assigned_offline_conversion_data_sets?business=${cfg.businessId}&fields=id,name,tasks&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
    SAFE_META_ID_RE.test(cfg.businessId) && graphUserId
      ? metaGraphFetch<{ data?: Array<{ id: string; name: string; tasks?: string[] }> }>(
          `/${graphUserId}/assigned_creative_folders?business=${cfg.businessId}&fields=id,name,tasks&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
    SAFE_META_ID_RE.test(cfg.businessId) && leadPageId
      ? metaGraphFetch<{ data?: Array<{ id: string; name: string; tasks?: string[] }> }>(
          `/${leadPageId}/assigned_users?business=${cfg.businessId}&fields=id,name,tasks&limit=100`,
          cfg.accessToken
        )
      : Promise.resolve(null),
  ]);

  if (systemUserRes?.ok && systemUserRes.data?.id === cfg.systemUserId) {
    overview.systemUser.verifiedLive = true;
    overview.systemUser.liveId = systemUserRes.data.id;
    overview.systemUser.liveName = systemUserRes.data.name || meRes.data?.name;
  }

  if (permRes.ok && Array.isArray(permRes.data?.data)) {
    overview.permissions = permRes.data.data;
  }

  if (pagesRes.ok && Array.isArray(pagesRes.data?.data)) {
    overview.verifiedPages = pagesRes.data.data.map(
      (p): MetaVerifiedPage => ({
        id: p.id,
        name: p.name,
        category: p.category,
        fanCount: typeof p.fan_count === 'number' ? p.fan_count : undefined,
        instagramAccount: p.instagram_business_account
          ? {
              id: p.instagram_business_account.id,
              username: p.instagram_business_account.username,
              followersCount: p.instagram_business_account.followers_count,
              mediaCount: p.instagram_business_account.media_count,
            }
          : null,
      })
    );
  }

  const wabas = new Map<string, MetaWabaRecord>();
  for (const result of [wabaRes, businessOwnedWabaRes, businessClientWabaRes]) {
    if (result?.ok && Array.isArray(result.data?.data)) {
      for (const waba of result.data.data) wabas.set(waba.id, waba);
    }
  }
  if (configuredWabaRes?.ok && configuredWabaRes.data?.id) {
    wabas.set(configuredWabaRes.data.id, configuredWabaRes.data);
  }

  overview.verifiedWabas = Array.from(wabas.values()).map(
    (w): MetaVerifiedWaba => ({
      id: w.id,
      name: w.name,
      currency: w.currency,
      reviewStatus: w.account_review_status,
      phoneNumbers: Array.isArray(w.phone_numbers?.data)
        ? w.phone_numbers.data.map((pn) => ({
            id: pn.id,
            displayPhoneNumber: pn.display_phone_number,
            verifiedName: pn.verified_name,
            qualityRating: pn.quality_rating,
            codeVerificationStatus: pn.code_verification_status,
          }))
        : [],
    })
  );

  if (overview.verifiedWabas.length > 0) {
    if (!overview.configuredIds.wabaId && overview.verifiedWabas[0]?.id) {
      overview.configuredIds.wabaId = overview.verifiedWabas[0].id;
    }
    const firstPhone = overview.verifiedWabas.flatMap((w) => w.phoneNumbers)[0];
    if (!overview.configuredIds.waPhoneNumberId && firstPhone?.id) {
      overview.configuredIds.waPhoneNumberId = firstPhone.id;
    }
  }

  if (appsRes?.ok && Array.isArray(appsRes.data?.data)) {
    overview.verifiedApps = appsRes.data.data;
  }
  if (pixelsRes?.ok && Array.isArray(pixelsRes.data?.data)) {
    overview.verifiedPixels = pixelsRes.data.data;
  }
  if (creativeFoldersRes?.ok && Array.isArray(creativeFoldersRes.data?.data)) {
    overview.verifiedCreativeFolders = creativeFoldersRes.data.data;
  }
  if (pageUsersRes?.ok && Array.isArray(pageUsersRes.data?.data)) {
    const leadUser = pageUsersRes.data.data.find(
      (user) => user.id === graphUserId && user.tasks?.includes('MANAGE_LEADS')
    );
    if (leadPageId && graphUserId && leadUser) {
      overview.verifiedLeadAccess = {
        pageId: leadPageId,
        systemUserId: graphUserId,
        tasks: leadUser.tasks || [],
      };
    }
  }

  if (catalogsRes.ok && Array.isArray(catalogsRes.data?.data)) {
    overview.verifiedCatalogs = catalogsRes.data.data.map(
      (c): MetaVerifiedCatalog => ({
        id: c.id,
        name: c.name,
        productCount: typeof c.product_count === 'number' ? c.product_count : undefined,
      })
    );
  }

  const datasets = new Map<string, { id: string; name: string; lastFiredTime?: string }>();
  if (datasetsRes?.ok && Array.isArray(datasetsRes.data?.data)) {
    for (const dataset of datasetsRes.data.data) {
      datasets.set(dataset.id, { id: dataset.id, name: dataset.name });
    }
  }
  if (datasetRes?.ok && datasetRes.data?.id) {
    datasets.set(datasetRes.data.id, {
      id: datasetRes.data.id,
      name: datasetRes.data.name || datasetRes.data.id,
      lastFiredTime: datasetRes.data.last_fired_time,
    });
  }
  overview.verifiedDatasets = Array.from(datasets.values());
  overview.verifiedDataset =
    overview.verifiedDatasets.find((dataset) => dataset.id === cfg.datasetId) ||
    overview.verifiedDatasets[0] ||
    null;

  // Upgrade Business Suite assignments when the Graph API returns the same asset.
  overview.declaredPortfolioAssets = declaredAssets.map((asset) => {
    const normName = asset.name.trim().toLowerCase();
    if (asset.category === 'Facebook Page') {
      const match = overview.verifiedPages.find((p) => p.name.trim().toLowerCase() === normName);
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'Instagram Account') {
      const match = overview.verifiedPages.find(
        (p) => p.instagramAccount?.username.toLowerCase() === normName
      )?.instagramAccount;
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'App') {
      const match = overview.verifiedApps.find((app) => app.name.trim().toLowerCase() === normName);
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'Lead Access' && overview.verifiedLeadAccess) {
      const leadAccess = overview.verifiedLeadAccess;
      const match = overview.verifiedPages.find(
        (p) => p.id === leadAccess.pageId && p.name.trim().toLowerCase() === normName
      );
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'WhatsApp Account') {
      const match = overview.verifiedWabas.find((w) => w.name.trim().toLowerCase() === normName);
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'Catalog') {
      const matches = overview.verifiedCatalogs.filter((c) =>
        normName.includes(c.name.trim().toLowerCase())
      );
      const catalogIndex = Number(asset.name.match(/#(\d+)/)?.[1] || 1) - 1;
      const match = matches[catalogIndex];
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'Pixel') {
      const match = overview.verifiedPixels.find((p) => p.name.trim().toLowerCase() === normName);
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'Dataset') {
      const match = overview.verifiedDatasets.find((d) => d.name.trim().toLowerCase() === normName);
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    if (asset.category === 'Creative Folder') {
      const match = overview.verifiedCreativeFolders.find(
        (folder) => folder.name.trim().toLowerCase() === normName
      );
      if (match) return { ...asset, verificationStatus: 'verified_live', verifiedId: match.id };
    }
    return asset;
  });

  return overview;
}

export async function sendMetaConversionsEvent(
  input: {
    datasetId?: string;
    eventName: string;
    value?: number;
    currency?: string;
    email?: string;
    phone?: string;
    externalId?: string;
    eventSourceUrl?: string;
    actionSource?: string;
    testEventCode?: string;
  },
  cfWhatsApp?: CloudflareWhatsAppStatus | null
): Promise<MetaCapiDispatchResult> {
  const cfg = getMetaEnvConfig(cfWhatsApp);
  if (!cfg.accessToken) {
    throw new Error('META_ACCESS_TOKEN is not configured in Settings > Secrets.');
  }

  const datasetId = String(input.datasetId || cfg.datasetId || '').trim();
  if (!SAFE_META_ID_RE.test(datasetId)) {
    throw new Error('Valid numeric Meta Dataset / Pixel ID is required (set META_DATASET_ID or enter Dataset ID).');
  }

  const eventName = String(input.eventName || '').trim();
  if (!ALLOWED_CAPI_EVENTS.has(eventName)) {
    throw new Error(`Unsupported Conversions API event name "${eventName}".`);
  }

  const currency = String(input.currency || 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error('Currency must be a valid 3-letter ISO code (e.g., USD, PKR).');
  }

  const actionSource = ALLOWED_ACTION_SOURCES.has(String(input.actionSource || 'website'))
    ? String(input.actionSource || 'website')
    : 'website';

  const userData: Record<string, string[]> = {};
  if (input.email && input.email.trim()) {
    userData['em'] = [sha256Hex(input.email)];
  }
  if (input.phone && input.phone.replace(/\D/g, '')) {
    userData['ph'] = [sha256Hex(input.phone.replace(/\D/g, ''))];
  }
  if (input.externalId && input.externalId.trim()) {
    userData['external_id'] = [sha256Hex(input.externalId)];
  }

  const eventId = `pb-capi-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const eventPayload: Record<string, unknown> = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: actionSource,
    event_source_url:
      input.eventSourceUrl && input.eventSourceUrl.startsWith('https://')
        ? input.eventSourceUrl
        : 'https://playbeat.digital',
    user_data: userData,
  };

  const numValue = Number(input.value);
  if (Number.isFinite(numValue) && numValue > 0) {
    eventPayload['custom_data'] = {
      currency,
      value: Number(numValue.toFixed(2)),
    };
  }

  const body: Record<string, unknown> = {
    data: [eventPayload],
    ...(input.testEventCode?.trim() ? { test_event_code: input.testEventCode.trim().slice(0, 40) } : {}),
  };

  const res = await metaGraphFetch<{ events_received?: number; fbtrace_id?: string }>(
    `/${datasetId}/events`,
    cfg.accessToken,
    { method: 'POST', body }
  );

  if (!res.ok) {
    return {
      ok: false,
      datasetId,
      eventName,
      eventId,
      eventsReceived: 0,
      error: res.error,
    };
  }

  return {
    ok: true,
    datasetId,
    eventName,
    eventId,
    eventsReceived: Number(res.data?.events_received || 1),
    fbtraceId: res.data?.fbtrace_id,
  };
}

export async function sendWhatsAppCloudMessage(
  input: {
    phoneNumberId?: string;
    to: string;
    mode?: 'text' | 'template';
    body?: string;
    templateName?: string;
    languageCode?: string;
  },
  cfWhatsApp?: CloudflareWhatsAppStatus | null
): Promise<MetaWhatsAppSendResult> {
  const cfg = getMetaEnvConfig(cfWhatsApp);
  if (!cfg.accessToken) {
    throw new Error('META_ACCESS_TOKEN is not configured in Settings > Secrets.');
  }

  const phoneNumberId = String(input.phoneNumberId || cfg.waPhoneNumberId || '').trim();
  if (!SAFE_META_ID_RE.test(phoneNumberId)) {
    throw new Error('Valid numeric WhatsApp Phone Number ID is required (META_WA_PHONE_NUMBER_ID or Cloudflare KV).');
  }

  const to = String(input.to || '').replace(/\D/g, '');
  if (!SAFE_PHONE_RE.test(to)) {
    throw new Error('Recipient phone number must contain 7–16 digits with country code (E.164 digits).');
  }

  const mode = input.mode === 'template' ? 'template' : 'text';
  let payload: Record<string, unknown>;

  if (mode === 'template') {
    const templateName = String(input.templateName || 'hello_world').trim();
    if (!/^[a-z0-9_]{1,128}$/.test(templateName)) {
      throw new Error('Template name must contain lowercase letters, digits, or underscores.');
    }
    const languageCode = String(input.languageCode || 'en_US').trim();
    payload = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
      },
    };
  } else {
    const textBody = String(input.body || '').trim();
    if (!textBody || textBody.length > 1024) {
      throw new Error('Message text must be 1–1024 characters.');
    }
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: false, body: textBody },
    };
  }

  const res = await metaGraphFetch<{
    contacts?: Array<{ wa_id?: string }>;
    messages?: Array<{ id?: string }>;
  }>(`/${phoneNumberId}/messages`, cfg.accessToken, {
    method: 'POST',
    body: payload,
  });

  if (!res.ok) {
    return {
      ok: false,
      phoneNumberId,
      to,
      error: res.error,
    };
  }

  return {
    ok: true,
    phoneNumberId,
    to,
    messageId: res.data?.messages?.[0]?.id,
    waId: res.data?.contacts?.[0]?.wa_id,
  };
}
