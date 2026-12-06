import { db } from "@/lib/db";
import { findBureauMatch } from "@/lib/bureaux";
import { getWilayaByCode } from "@/lib/wilayas";
import { ZR_WILAYA_TERRITORIES, normalizeZRSearchedText } from "@/lib/zr-territories";

const ZR_BASE = "https://api.zrexpress.app";
const ZR_VERSION = "1";

export interface ZRSettings {
  secretKey: string;
  tenantId: string;
}

export interface ZRParcel {
  id: string;
  trackingNumber: string;
  status?: string;
  stateName?: string;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  wilaya?: string;
  amount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ZRStateHistory {
  id: string;
  stateName: string;
  stateDate: string;
  note?: string;
  agentName?: string;
}

// ── Settings helpers ──────────────────────────────────────────────────────────

let cachedSettings: { settings: ZRSettings | null; timestamp: number } | null = null;

export async function getZRSettings(): Promise<ZRSettings | null> {
  const now = Date.now();
  if (cachedSettings && now - cachedSettings.timestamp < 60000) {
    return cachedSettings.settings;
  }

  const rows = await db.setting.findMany({
    where: { key: { in: ["zr_secret_key", "zr_tenant_id"] } },
  });
  const map = Object.fromEntries(rows.map((r: any) => [r.key, r.value]));
  const secretKey = map.zr_secret_key ? String(map.zr_secret_key).trim() : process.env.ZR_EXPRESS_SECRET_KEY?.trim();
  const tenantId = map.zr_tenant_id ? String(map.zr_tenant_id).trim() : process.env.ZR_EXPRESS_TENANT_ID?.trim();

  if (!secretKey || !tenantId) {
    cachedSettings = { settings: null, timestamp: now };
    return null;
  }

  const settings = { secretKey, tenantId };
  cachedSettings = { settings, timestamp: now };
  return settings;
}

export async function saveZRSettings(settings: ZRSettings): Promise<void> {
  const secretKey = settings.secretKey.trim();
  const tenantId = settings.tenantId.trim();
  await Promise.all([
    db.setting.upsert({
      where: { key: "zr_secret_key" },
      create: { key: "zr_secret_key", value: secretKey },
      update: { value: secretKey },
    }),
    db.setting.upsert({
      where: { key: "zr_tenant_id" },
      create: { key: "zr_tenant_id", value: tenantId },
      update: { value: tenantId },
    }),
  ]);
}

// ── HTTP helper ───────────────────────────────────────────────────────────────

async function zrFetch<T>(
  settings: ZRSettings,
  path: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; data?: T; error?: string; status?: number; rawBody?: string }> {
  const url = `${ZR_BASE}/api/v${ZR_VERSION}${path}`;
  
  // Mask secret key for safe console logs
  const maskedKey = settings.secretKey
    ? (settings.secretKey.length > 8
        ? `${settings.secretKey.slice(0, 4)}...${settings.secretKey.slice(-4)}`
        : "****")
    : "missing";
  
  console.log(`[ZR Express API Request] Method: ${options.method ?? "GET"} | URL: ${url}`);
  console.log(`[ZR Express API Request] Headers: X-Tenant-Id="${settings.tenantId}" | Authorization="Bearer ${maskedKey}"`);
  if (options.body) {
    console.log(`[ZR Express API Request] Payload:`, options.body);
  }

  const isJwt = settings.secretKey.startsWith("eyJ");
  const defaultHeaders: Record<string, string> = {
    "Accept": "application/json",
    "Content-Type": "application/json",
    "X-Tenant": settings.tenantId,
    "X-Api-Key": settings.secretKey,
    "X-Tenant-Id": settings.tenantId,
  };
  if (isJwt) {
    defaultHeaders["Authorization"] = `Bearer ${settings.secretKey}`;
  }

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        ...defaultHeaders,
        ...(options.headers as Record<string, string> | undefined),
      },
      cache: "no-store",
    });

    const text = await res.text();
    console.log(`[ZR Express API Response] Status: ${res.status} ${res.statusText}`);
    console.log(`[ZR Express API Response] Raw Body:`, text);

    let json: unknown;
    try { json = JSON.parse(text); } catch { json = { message: text }; }

    if (!res.ok) {
      let errStr = "";
      if (json && typeof json === "object") {
        const j = json as Record<string, any>;
        if (Array.isArray(j.errors)) {
          errStr = j.errors.map((e: any) => typeof e === "string" ? e : (e.description || e.message || JSON.stringify(e))).join(" | ");
        } else if (j.errors && typeof j.errors === "object") {
          const errList: string[] = [];
          for (const [key, val] of Object.entries(j.errors)) {
            if (Array.isArray(val)) errList.push(`${key}: ${val.join(", ")}`);
            else if (typeof val === "string") errList.push(`${key}: ${val}`);
          }
          if (errList.length > 0) errStr = errList.join(" | ");
        }
        if (!errStr && typeof j.detail === "string" && j.detail) errStr = j.detail;
        if (!errStr && typeof j.message === "string" && j.message) errStr = j.message;
        if (!errStr && typeof j.error === "string" && j.error) errStr = j.error;
        if (!errStr && typeof j.title === "string" && j.title) errStr = j.title;
      }
      if (!errStr && text) {
        errStr = text.length > 300 ? text.slice(0, 300) + "..." : text;
      }
      const finalErr = errStr || `HTTP ${res.status}`;
      console.error(`[ZR Express API Error] Failed with message:`, finalErr);
      return { ok: false, error: finalErr, status: res.status, rawBody: text };
    }
    return { ok: true, data: json as T };
  } catch (e) {
    console.error(`[ZR Express API Exception] Network or runtime error:`, e);
    return { ok: false, error: e instanceof Error ? e.message : "Network error", status: 500 };
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function zrGetParcelByTracking(
  settings: ZRSettings,
  trackingNumber: string
): Promise<{ ok: boolean; data?: ZRParcel; error?: string }> {
  return zrFetch<ZRParcel>(settings, `/parcels/${encodeURIComponent(trackingNumber)}`);
}

export async function zrGetStateHistory(
  settings: ZRSettings,
  parcelId: string
): Promise<{ ok: boolean; data?: ZRStateHistory[]; error?: string }> {
  return zrFetch<ZRStateHistory[]>(settings, `/parcels/${encodeURIComponent(parcelId)}/state-history`);
}

export async function zrCreateParcel(
  settings: ZRSettings,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; data?: ZRParcel; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<ZRParcel>(settings, "/parcels", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface ZRBulkParcelsResponse {
  totalRequested: number;
  successCount: number;
  failureCount: number;
  successes: Array<{
    index: number;
    parcelId: string;
    trackingNumber?: string | null;
    externalId?: string | null;
  }>;
  failures: Array<{
    index: number;
    errorCode?: string | null;
    errorMessage?: string | null;
    externalId?: string | null;
  }>;
}

export async function zrCreateBulkParcels(
  settings: ZRSettings,
  parcels: Array<Record<string, unknown>>
): Promise<{ ok: boolean; data?: ZRBulkParcelsResponse; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<ZRBulkParcelsResponse>(settings, "/parcels/bulk", {
    method: "POST",
    body: JSON.stringify({ parcels }),
  });
}

export async function zrCreateBulkRefundParcels(
  settings: ZRSettings,
  parcels: Array<Record<string, unknown>>
): Promise<{ ok: boolean; data?: ZRBulkParcelsResponse; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<ZRBulkParcelsResponse>(settings, "/parcels/bulk-refund", {
    method: "POST",
    body: JSON.stringify({ parcels }),
  });
}

export interface ZRUpdateParcelStatePayload {
  parcelId: string;
  newStateId: string;
  deliveryPersonId?: string | null;
  arrivalHubId?: string | null;
  comment?: string | null;
}

export interface ZRUpdateParcelStateResponse {
  parcelId: string;
  newStateId: string;
  newStateName?: string | null;
  trackingNumber?: string | null;
}

export async function zrUpdateParcelState(
  settings: ZRSettings,
  parcelId: string,
  payload: ZRUpdateParcelStatePayload
): Promise<{ ok: boolean; data?: ZRUpdateParcelStateResponse; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<ZRUpdateParcelStateResponse>(settings, `/parcels/${encodeURIComponent(parcelId)}/state`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export interface ZRUpdateDeliveryAddressPayload {
  parcelId: string;
  deliveryAddress?: {
    cityTerritoryId: string;
    districtTerritoryId: string;
    street?: string | null;
  };
  hubId?: string | null;
}

export async function zrUpdateDeliveryAddress(
  settings: ZRSettings,
  id: string,
  payload: ZRUpdateDeliveryAddressPayload
): Promise<{ ok: boolean; data?: { id?: string | null }; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<{ id?: string | null }>(settings, `/parcels/${encodeURIComponent(id)}/deliveryAddress`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function zrTestConnection(settings: ZRSettings): Promise<{ ok: boolean; status?: number; error?: string; rawBody?: string }> {
  console.log(`[ZR Express Connection Test] Initiating connection test...`);
  const res = await zrFetch(settings, "/users/profile");
  console.log(`[ZR Express Connection Test] Completed. Status: ${res.ok ? "SUCCESS ✓" : "FAILED ✗"}`);
  if (!res.ok) {
    console.error(`[ZR Express Connection Test] Error description: ${res.error}`);
  }
  return {
    ok: res.ok,
    status: res.status,
    error: res.error,
    rawBody: res.rawBody
  };
}

// ── Catalog & Stock Management API ────────────────────────────────────────────

export interface ZRProductPayload {
  name: string;
  categoryId: string;
  subCategoryId: string;
  basePrice: number;
  purchasePrice?: number;
  length: number;
  width: number;
  height: number;
  weight?: number;
  localStock: number;
  sku?: string;
}

export interface ZRUpdateProductPayload {
  id: string;
  name?: string;
  categoryId?: string;
  subCategoryId?: string;
  purchasePrice?: number;
  length?: number;
  width?: number;
  height?: number;
  weight?: number;
  sku?: string;
}

function sanitizeZRProductName(name: string): string {
  // ZR Express forbids "|" and requires 2..200 characters
  const cleaned = String(name || "").replace(/\|/g, "-").replace(/\s+/g, " ").trim();
  const sliced = cleaned.slice(0, 200);
  return sliced.length >= 2 ? sliced : "Produit EL HUYAM";
}

export async function zrSearchCategories(
  settings: ZRSettings,
  keyword = "",
  pageNumber = 1,
  pageSize = 50,
  includeSubCategories = true
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<any>(settings, "/categories/search", {
    method: "POST",
    body: JSON.stringify({
      keyword,
      pageNumber,
      pageSize,
      includeSubCategories,
    }),
  });
}

export async function zrCreateProduct(
  settings: ZRSettings,
  payload: ZRProductPayload
): Promise<{ ok: boolean; data?: { id: string }; error?: string; status?: number; rawBody?: string }> {
  if (!(payload.basePrice > 0)) {
    return { ok: false, error: "Base price must be greater than 0.", status: 400 };
  }
  if (payload.purchasePrice !== undefined && !(payload.purchasePrice > 0)) {
    return { ok: false, error: "Purchase price must be greater than 0.", status: 400 };
  }

  // Strictly match CreateProductRequest schema (additionalProperties: false — no extra keys like `id`)
  const body: ZRProductPayload = {
    name: sanitizeZRProductName(payload.name),
    categoryId: payload.categoryId,
    subCategoryId: payload.subCategoryId,
    basePrice: Number(payload.basePrice),
    length: Number(payload.length),
    width: Number(payload.width),
    height: Number(payload.height),
    localStock: Math.max(0, Math.trunc(Number(payload.localStock))),
    ...(payload.purchasePrice !== undefined ? { purchasePrice: Number(payload.purchasePrice) } : {}),
    ...(payload.weight !== undefined ? { weight: Number(payload.weight) } : {}),
    ...(payload.sku ? { sku: payload.sku.trim() } : {}),
  };

  return zrFetch<{ id: string }>(settings, "/products", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function zrUpdateProduct(
  settings: ZRSettings,
  id: string,
  payload: ZRUpdateProductPayload
): Promise<{ ok: boolean; data?: { id: string }; error?: string; status?: number; rawBody?: string }> {
  if (payload.purchasePrice !== undefined && !(payload.purchasePrice > 0)) {
    return { ok: false, error: "Purchase price must be greater than 0.", status: 400 };
  }

  // Strictly match UpdateProductRequest schema (additionalProperties: false — basePrice/localStock use dedicated PATCH endpoints)
  const body: ZRUpdateProductPayload = {
    id,
    ...(payload.name !== undefined ? { name: sanitizeZRProductName(payload.name) } : {}),
    ...(payload.categoryId !== undefined ? { categoryId: payload.categoryId } : {}),
    ...(payload.subCategoryId !== undefined ? { subCategoryId: payload.subCategoryId } : {}),
    ...(payload.purchasePrice !== undefined ? { purchasePrice: Number(payload.purchasePrice) } : {}),
    ...(payload.length !== undefined ? { length: Number(payload.length) } : {}),
    ...(payload.width !== undefined ? { width: Number(payload.width) } : {}),
    ...(payload.height !== undefined ? { height: Number(payload.height) } : {}),
    ...(payload.weight !== undefined ? { weight: Number(payload.weight) } : {}),
    ...(payload.sku !== undefined ? { sku: payload.sku.trim() } : {}),
  };

  return zrFetch<{ id: string }>(settings, `/products/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function zrUpdateProductPrice(
  settings: ZRSettings,
  id: string,
  basePrice: number
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  if (!(basePrice > 0)) {
    return { ok: false, error: "Base price must be greater than 0.", status: 400 };
  }
  return zrFetch<any>(settings, `/products/${encodeURIComponent(id)}/price`, {
    method: "PATCH",
    body: JSON.stringify({ id, basePrice: Number(basePrice) }),
  });
}

export async function zrUpdateProductLocalStock(
  settings: ZRSettings,
  productId: string,
  localStock: number
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<any>(settings, `/products/product/${encodeURIComponent(productId)}/local-stock`, {
    method: "PATCH",
    body: JSON.stringify({ productId, localStock: Math.max(0, Math.trunc(Number(localStock))) }),
  });
}

export async function zrCreateStockMovement(
  settings: ZRSettings,
  products: Array<{ productId: string; quantity: number }>
): Promise<{ ok: boolean; data?: { id: string }; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<{ id: string }>(settings, "/stock-movements/product/warehouse-stock/user", {
    method: "POST",
    body: JSON.stringify({ products }),
  });
}

// ── Customers API ─────────────────────────────────────────────────────────────

export interface ZRCustomerPayload {
  name: string;
  phone: {
    number1: string;
    number2?: string;
    number3?: string;
  };
  timeSlot?: "morning" | "afternoon" | "evening";
  instruction?: string;
  deliveryPreference?: "home" | "pickup-point";
  addresses?: Array<{
    street?: string;
    city?: string;
    district?: string;
    postalCode?: string;
    country?: string;
    cityTerritoryId?: string;
    districtTerritoryId?: string;
    isPrimary?: boolean;
  }>;
}

export async function zrCreateIndividualCustomer(
  settings: ZRSettings,
  payload: ZRCustomerPayload
): Promise<{ ok: boolean; data?: { id: string }; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<{ id: string }>(settings, "/customers/individual", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function zrSearchCustomers(
  settings: ZRSettings,
  keyword?: string,
  pageNumber = 1,
  pageSize = 10
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<any>(settings, "/customers/search", {
    method: "POST",
    body: JSON.stringify({
      keyword,
      pageNumber,
      pageSize,
      includePrimaryAddressOnly: true,
    }),
  });
}

export async function zrSearchTerritories(
  settings: ZRSettings,
  keyword?: string
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<any>(settings, "/territories/search", {
    method: "POST",
    body: JSON.stringify({
      keyword,
      pageSize: 50,
      pageNumber: 1,
    }),
  });
}

// Pickup-point (stop desk) parcels require a top-level `hubId` in the
// create-parcel payload — resolved by searching ZR's hub directory by name.
export async function zrSearchHubs(
  settings: ZRSettings,
  keyword?: string,
  pageNumber = 1,
  pageSize = 50
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  return zrFetch<any>(settings, "/hubs/search", {
    method: "POST",
    body: JSON.stringify({
      keyword: keyword ?? "",
      pageSize,
      pageNumber,
    }),
  });
}

const territoryCache = new Map<string, { cityTerritoryId: string; districtTerritoryId: string }>();

export async function resolveZRTerritoryIds(
  settings: ZRSettings,
  wilayaName: string,
  wilayaCode: string,
  city?: string | null,
  street?: string | null
): Promise<{ cityTerritoryId: string; districtTerritoryId: string }> {
  const cacheKey = `${wilayaCode}_${wilayaName}_${city ?? ""}_${street ?? ""}`;
  if (territoryCache.has(cacheKey)) {
    return territoryCache.get(cacheKey)!;
  }

  // 1. Look up exact Wilaya Entry from verified ZR dictionary
  const wilayaEntry =
    ZR_WILAYA_TERRITORIES[wilayaCode] ||
    Object.values(ZR_WILAYA_TERRITORIES).find(
      (v) =>
        v.name.toLowerCase() === (wilayaName || "").toLowerCase() ||
        v.normName.toLowerCase() === normalizeZRSearchedText(wilayaName || "").toLowerCase() ||
        (v.nameAr && v.nameAr === wilayaName)
    );

  // If wilaya entry not found or not deliverable, safe fallback to Alger
  if (!wilayaEntry || !wilayaEntry.zrWilayaId) {
    const fallback = {
      cityTerritoryId: "d134c182-7dac-4655-9d9b-bbdb62aa2ec4", // Alger Wilaya ID
      districtTerritoryId: "8c97a133-681b-4da4-8466-2f6110557fa2", // Alger Centre Commune ID
    };
    territoryCache.set(cacheKey, fallback);
    return fallback;
  }

  const wilayaTerritoryId = wilayaEntry.zrWilayaId;
  const defaultCommuneTerritoryId = wilayaEntry.zrDefaultCommuneId || wilayaTerritoryId;

  // 2. Extract candidate commune search terms from city and street
  const candidatesSet = new Set<string>();
  const cleanWord = (s: string) =>
    normalizeZRSearchedText(s)
      .replace(/hub|bureau|مكتب|–|-|\d+/gi, " ")
      .trim();

  if (city && city.trim()) {
    const cleanCi = cleanWord(city);
    if (cleanCi.length >= 3) candidatesSet.add(cleanCi);
  }
  if (street && street.trim()) {
    const cleanSt = cleanWord(street);
    if (cleanSt.length >= 3) candidatesSet.add(cleanSt);
  }

  const candidates = Array.from(candidatesSet).filter((c) => !/^\d+$/.test(c));

  // 3. Search ZR Express for commune belonging to THIS specific wilaya
  for (const query of candidates) {
    try {
      const res = await zrSearchTerritories(settings, query);
      const rawItems = res.data?.items || (Array.isArray(res.data) ? res.data : []);
      if (res.ok && Array.isArray(rawItems)) {
        const match = rawItems.find(
          (i: any) =>
            i.level === "commune" &&
            (i.parentId === wilayaTerritoryId || i.cityTerritoryId === wilayaTerritoryId)
        );
        if (match?.id) {
          const result = {
            cityTerritoryId: wilayaTerritoryId,
            districtTerritoryId: match.id,
          };
          territoryCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // continue candidate loop
    }
  }

  // 4. Guaranteed Wilaya Default (NEVER sends to another wilaya!)
  const result = {
    cityTerritoryId: wilayaTerritoryId,
    districtTerritoryId: defaultCommuneTerritoryId,
  };
  territoryCache.set(cacheKey, result);
  return result;
}

export async function zrGetAllHubs(
  settings: ZRSettings
): Promise<{ ok: boolean; data?: any; error?: string; status?: number; rawBody?: string }> {
  const allItems: any[] = [];
  for (let page = 1; page <= 5; page++) {
    const searchRes = await zrSearchHubs(settings, "", page, 100);
    if (!searchRes.ok) {
      if (page === 1) break;
      return { ok: true, data: { items: allItems } };
    }
    const items = searchRes.data?.items || (Array.isArray(searchRes.data) ? searchRes.data : []);
    if (!Array.isArray(items) || items.length === 0) break;
    allItems.push(...items);
    if (items.length < 100) break;
  }
  if (allItems.length > 0) {
    return { ok: true, data: { items: allItems } };
  }
  return zrFetch<any>(settings, "/hubs");
}

export interface ZRStopdeskResolution {
  hubId: string;
  cityTerritoryId?: string;
  districtTerritoryId?: string;
  hubName?: string;
}

const stopdeskCache = new Map<string, ZRStopdeskResolution>();

function isActivePickupHub(h: any): boolean {
  return (
    h?.isVisible !== false &&
    h?.isPickupPoint === true &&
    h?.isPickup !== false &&
    h?.pickup !== false &&
    String(h?.type || h?.hubType || "").toLowerCase() !== "sorting-center"
  );
}

/**
 * Resolves the exact ZR Express active Stopdesk `hubId` AND matching territory IDs.
 * Uses our synced 85-Stopdesk directory first (100% deterministic, never selects a
 * Hold / Sorting / Non-Stopdesk hub like HUB CHERAGA), and falls back to paginated
 * live ZR Express /hubs/search filtered strictly to `isVisible && isPickupPoint`.
 */
export async function resolveZRStopdeskDetails(
  settings: ZRSettings,
  wilayaName: string,
  wilayaCode: string,
  city?: string | null,
  street?: string | null
): Promise<ZRStopdeskResolution | null> {
  const rawCity = city || "";
  const rawStreet = street || "";
  const cacheKey = `${wilayaCode}_${wilayaName}_${rawCity}_${rawStreet}`;
  if (stopdeskCache.has(cacheKey)) {
    return stopdeskCache.get(cacheKey)!;
  }

  // 1. Deterministic match against the 85 verified ZR Express Stopdesk bureaus
  const matchedBureau = findBureauMatch(wilayaCode, rawStreet, rawCity);
  if (matchedBureau && matchedBureau.isHub && matchedBureau.zrHubId) {
    const resolved: ZRStopdeskResolution = {
      hubId: matchedBureau.zrHubId,
      cityTerritoryId: matchedBureau.cityTerritoryId,
      districtTerritoryId: matchedBureau.districtTerritoryId,
      hubName: matchedBureau.name,
    };
    stopdeskCache.set(cacheKey, resolved);
    return resolved;
  }

  // 2. Fallback: Live paginated ZR Express hub search (strictly pickup-point & visible)
  const targetWilayaEntry = ZR_WILAYA_TERRITORIES[wilayaCode];
  const targetWilayaId = targetWilayaEntry?.zrWilayaId;
  const cleanSearch = normalizeZRSearchedText(
    (matchedBureau?.commune || rawCity || rawStreet || wilayaName || "")
      .replace(/[\u0600-\u06FF\u0750-\u077F]+/g, " ")
      .replace(/\b(bureau|stop\s*desk|hub)\b/gi, " ")
      .replace(/(^|[^\d])\d{2}(?=[^\d]|$)/g, "$1 ")
      .replace(/\s+/g, " ")
      .trim()
  ).toLowerCase();

  try {
    const allRes = await zrGetAllHubs(settings);
    const rawItems = allRes.data?.items || (Array.isArray(allRes.data) ? allRes.data : []);
    if (Array.isArray(rawItems) && rawItems.length > 0) {
      const pickupItems = rawItems.filter(isActivePickupHub);
      const wilayaPool = targetWilayaId
        ? pickupItems.filter((h: any) => h.address?.cityTerritoryId === targetWilayaId)
        : pickupItems;
      const pool = wilayaPool.length > 0 ? wilayaPool : pickupItems;

      const matched =
        (cleanSearch &&
          pool.find((h: any) => {
            const hName = normalizeZRSearchedText(h.name || "").toLowerCase();
            const hDist = normalizeZRSearchedText(h.address?.district || "").toLowerCase();
            return hName.includes(cleanSearch) || (hDist && cleanSearch.includes(hDist));
          })) ||
        (wilayaPool.length > 0 ? wilayaPool[0] : undefined);

      const foundId = matched?.id || matched?.hubId;
      if (foundId) {
        const resolved: ZRStopdeskResolution = {
          hubId: foundId,
          cityTerritoryId: matched?.address?.cityTerritoryId || targetWilayaId || undefined,
          districtTerritoryId: matched?.address?.districtTerritoryId || undefined,
          hubName: matched?.name,
        };
        stopdeskCache.set(cacheKey, resolved);
        return resolved;
      }
    }
  } catch {}

  return null;
}

export async function resolveZRHubId(
  settings: ZRSettings,
  param1: string,
  param2?: string,
  city?: string | null,
  street?: string | null
): Promise<string | null> {
  let wilayaName = "";
  let wilayaCode = "";
  let rawCity = city || "";
  let rawStreet = street || "";

  if (param2 && /^\d{2}$/.test(param2)) {
    wilayaName = param1;
    wilayaCode = param2;
  } else {
    rawStreet = param1 || "";
    wilayaName = param2 || "";
  }

  const resolved = await resolveZRStopdeskDetails(settings, wilayaName, wilayaCode, rawCity, rawStreet);
  return resolved?.hubId ?? null;
}
