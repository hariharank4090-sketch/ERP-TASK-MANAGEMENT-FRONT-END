/* eslint-disable @typescript-eslint/no-explicit-any */
import baseURL from "../config/baseURL";

interface FetchLinkParams {
    address: string;
    method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
    headers?: Record<string, string>;
    
   
    bodyData?: Record<string, any> | FormData | null | any[] | any;
    others?: RequestInit;
    autoHeaders?: boolean;
    loadingOn?: () => void;
    loadingOff?: () => void;
    bypassCache?: boolean;
}

const GET_CACHE_TTL_MS = 20_000;
const SESSION_CACHE_TTL_MS = 60_000;
const SESSION_REVALIDATE_AFTER_MS = 3_000;
const SESSION_CACHE_PREFIX = "agy_fetch_cache_v1::";
const MAX_CACHE_ENTRIES = 35;
const MAX_SESSION_ENTRIES = 15;
const MAX_SESSION_SERIALIZED_CHARS = 350_000;
const MAX_SESSION_ARRAY_LENGTH = 5_000;
const LARGE_ARRAY_THRESHOLD = 100_000;
const MAX_LARGE_CACHE_ENTRIES = 2;

interface CachedGetEntry {
    data: any;
    timestamp: number;
    isLarge: boolean;
}

const getResponseCache = new Map<string, CachedGetEntry>();
const inFlightGetRequests = new Map<string, Promise<any>>();
const revalidatedFromSession = new Set<string>();
let lastFetchScope = "";

const clearSessionFetchCache = () => {
    if (typeof sessionStorage === "undefined") return;
    try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(SESSION_CACHE_PREFIX)) {
                keysToRemove.push(k);
            }
        }
        for (const k of keysToRemove) {
            sessionStorage.removeItem(k);
        }
    } catch {
        // Ignore sessionStorage restrictions
    }
};

export const clearFetchCache = () => {
    getResponseCache.clear();
    inFlightGetRequests.clear();
    revalidatedFromSession.clear();
    clearSessionFetchCache();
};

if (typeof window !== "undefined") {
    window.addEventListener("auth:expired", clearFetchCache);
    window.addEventListener("work-created", clearFetchCache);
}

const syncScope = (scopeKey: string) => {
    if (lastFetchScope && lastFetchScope !== scopeKey) {
        clearFetchCache();
    } else if (!lastFetchScope && typeof sessionStorage !== "undefined") {
        // Prune stale entries from any previous user/company scope after a page refresh
        try {
            const expectedPrefix = `${SESSION_CACHE_PREFIX}${scopeKey}::`;
            const staleKeys: string[] = [];
            for (let i = 0; i < sessionStorage.length; i++) {
                const k = sessionStorage.key(i);
                if (k && k.startsWith(SESSION_CACHE_PREFIX) && !k.startsWith(expectedPrefix)) {
                    staleKeys.push(k);
                }
            }
            for (const k of staleKeys) {
                sessionStorage.removeItem(k);
            }
        } catch {
            // Ignore sessionStorage errors
        }
    }
    lastFetchScope = scopeKey;
};

const readSessionCachedGetResponse = (cacheKey: string): CachedGetEntry | null => {
    if (typeof sessionStorage === "undefined") return null;
    try {
        const raw = sessionStorage.getItem(`${SESSION_CACHE_PREFIX}${cacheKey}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CachedGetEntry;
        if (!parsed || typeof parsed.timestamp !== "number" || !parsed.data) {
            sessionStorage.removeItem(`${SESSION_CACHE_PREFIX}${cacheKey}`);
            return null;
        }
        if (Date.now() - parsed.timestamp >= SESSION_CACHE_TTL_MS) {
            sessionStorage.removeItem(`${SESSION_CACHE_PREFIX}${cacheKey}`);
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
};

const writeSessionCachedGetResponse = (cacheKey: string, json: any, timestamp: number) => {
    if (typeof sessionStorage === "undefined") return;
    if (Array.isArray(json?.data) && json.data.length > MAX_SESSION_ARRAY_LENGTH) return;
    try {
        const payload = JSON.stringify({
            data: json,
            timestamp,
            isLarge: false,
        });
        if (payload.length > MAX_SESSION_SERIALIZED_CHARS) return;

        // Enforce entry count cap
        const existingKeys: Array<{ key: string; ts: number }> = [];
        for (let i = 0; i < sessionStorage.length; i++) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(SESSION_CACHE_PREFIX)) {
                try {
                    const val = JSON.parse(sessionStorage.getItem(k) || "{}");
                    existingKeys.push({ key: k, ts: Number(val.timestamp) || 0 });
                } catch {
                    existingKeys.push({ key: k, ts: 0 });
                }
            }
        }
        if (existingKeys.length >= MAX_SESSION_ENTRIES) {
            existingKeys.sort((a, b) => a.ts - b.ts);
            const removeCount = existingKeys.length - MAX_SESSION_ENTRIES + 1;
            for (let i = 0; i < removeCount; i++) {
                sessionStorage.removeItem(existingKeys[i].key);
            }
        }

        const storageKey = `${SESSION_CACHE_PREFIX}${cacheKey}`;
        try {
            sessionStorage.setItem(storageKey, payload);
        } catch {
            // Quota exceeded: prune existing fetch cache entries and retry once
            clearSessionFetchCache();
            try {
                sessionStorage.setItem(storageKey, payload);
            } catch {
                // Ignore if quota still exceeded
            }
        }
    } catch {
        // Ignore serialization or storage errors
    }
};

const setCachedGetResponse = (cacheKey: string, json: any) => {
    const isLarge = Array.isArray(json?.data) && json.data.length > LARGE_ARRAY_THRESHOLD;

    if (isLarge) {
        let largeCount = 0;
        for (const [k, v] of getResponseCache.entries()) {
            if (v.isLarge) {
                largeCount++;
                if (largeCount >= MAX_LARGE_CACHE_ENTRIES) {
                    getResponseCache.delete(k);
                }
            }
        }
    }

    if (getResponseCache.has(cacheKey)) {
        getResponseCache.delete(cacheKey);
    }
    while (getResponseCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = getResponseCache.keys().next().value;
        if (oldestKey !== undefined) getResponseCache.delete(oldestKey);
        else break;
    }

    const now = Date.now();
    getResponseCache.set(cacheKey, {
        data: json,
        timestamp: now,
        isLarge,
    });
    if (!isLarge) {
        writeSessionCachedGetResponse(cacheKey, json, now);
    }
};


export interface ApiResponse<T = any> {
  
    pagination: any;
    errors: boolean;
    currentPage: number;
    totalRecords: number;
    pageSize: number;
    totalPages: number;
    limit: number;
    page: number;
    total: number;
    success: boolean;
    data: T[];
    message: string;
   
    others?: Record<string, any>;
}


export const fetchLink = async <T = any>({
    address,
    method = "GET",
    headers = {},
    bodyData = null,
    others = {},
    autoHeaders = false,
    loadingOn,
    loadingOff,
    bypassCache = false,
}: FetchLinkParams): Promise<ApiResponse<T>> => {
    const token = localStorage.getItem('token');
    const companyId = localStorage.getItem('companyId') || "";
    const scopeKey = `${token || ""}::${companyId}`;
    syncScope(scopeKey);

    const requestUrl = baseURL + address.replace(/\s+/g, "");
    const hasCustomHeaders = Object.keys(headers).length > 0;
    const isCacheableGet =
        method === "GET" &&
        !hasCustomHeaders &&
        !others?.signal &&
        others?.cache !== "no-store";
    const cacheKey = `${scopeKey}::${requestUrl}`;

    const isFormData = bodyData instanceof FormData;

    const defaultHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: 'Bearer ' + (token || ""),
    };

    const finalHeaders = autoHeaders
        ? defaultHeaders
        : { ...defaultHeaders, ...headers };

    if (isFormData) {
        delete finalHeaders["Content-Type"];
    }

    const options: RequestInit = {
        method,
        headers: finalHeaders,
        ...others,
    };

    if (["POST", "PUT", "DELETE", "PATCH"].includes(method)) {
        options.body = isFormData ? (bodyData as FormData) : JSON.stringify(bodyData || {});
    }

    const executeRequest = async (): Promise<ApiResponse<T>> => {
        const response = await fetch(requestUrl, options);

        if (response.status === 401 || response.status === 403) {
            clearFetchCache();
            window.dispatchEvent(new CustomEvent('auth:expired'));
            return {
                success: false,
                message: 'Unauthorized',
                data: [],
                errors: true,
                pagination: null,
                currentPage: 1,
                totalRecords: 0,
                pageSize: 10,
                totalPages: 0,
                limit: 10,
                page: 1,
                total: 0
            } as ApiResponse<T>;
        }

        if ((finalHeaders["Content-Type"] || "").includes("application/json")) {
            const json = (await response.json()) as ApiResponse<T>;
            
            // Check for 200 OK responses that are actually token errors
            if (
                json &&
                (json.success === false || (json as any).status === "error" || (json as any).status === false) &&
                json.message &&
                (json.message.toLowerCase().includes("token") ||
                 json.message.toLowerCase().includes("jwt") ||
                 json.message.toLowerCase().includes("unauthorized") ||
                 json.message.toLowerCase().includes("session expired"))
            ) {
                clearFetchCache();
                window.dispatchEvent(new CustomEvent('auth:expired'));
                return {
                    success: false,
                    message: json.message || 'Unauthorized',
                    data: [],
                    errors: true,
                    pagination: null,
                    currentPage: 1,
                    totalRecords: 0,
                    pageSize: 10,
                    totalPages: 0,
                    limit: 10,
                    page: 1,
                    total: 0
                } as ApiResponse<T>;
            }
            
            if (json && !json.data) {
                json.data = [];
            }

            if (method !== "GET" && response.ok && json?.success !== false) {
                clearFetchCache();
            } else if (isCacheableGet && response.ok && json && json.success !== false) {
                setCachedGetResponse(cacheKey, json);
            }
            
            return json;
        } else {
            if (method !== "GET" && response.ok) {
                clearFetchCache();
            }
            return (response as unknown) as ApiResponse<T>;
        }
    };

    const startDedupedRequest = () => {
        const p = executeRequest().finally(() => {
            if (inFlightGetRequests.get(cacheKey) === p) {
                inFlightGetRequests.delete(cacheKey);
            }
        });
        inFlightGetRequests.set(cacheKey, p);
        return p;
    };

    if (isCacheableGet && !bypassCache) {
        const cached = getResponseCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < GET_CACHE_TTL_MS) {
            getResponseCache.delete(cacheKey);
            getResponseCache.set(cacheKey, cached);
            return cached.data as ApiResponse<T>;
        }
        if (cached) {
            getResponseCache.delete(cacheKey);
        }

        const inFlight = inFlightGetRequests.get(cacheKey);
        if (inFlight) {
            try {
                if (loadingOn) loadingOn();
                return (await inFlight) as ApiResponse<T>;
            } finally {
                if (loadingOff) loadingOff();
            }
        }

        const sessionCached = readSessionCachedGetResponse(cacheKey);
        if (sessionCached) {
            getResponseCache.set(cacheKey, {
                data: sessionCached.data,
                timestamp: Date.now(),
                isLarge: false,
            });
            if (
                !revalidatedFromSession.has(cacheKey) &&
                Date.now() - sessionCached.timestamp >= SESSION_REVALIDATE_AFTER_MS
            ) {
                revalidatedFromSession.add(cacheKey);
                void startDedupedRequest().catch(() => {
                    // Silent background revalidation after browser refresh
                });
            }
            return sessionCached.data as ApiResponse<T>;
        }
    }

    const requestPromise = isCacheableGet && !bypassCache
        ? startDedupedRequest()
        : executeRequest();

    try {
        if (loadingOn) loadingOn();
        return await requestPromise;
    } catch (e) {
        console.error("Fetch Error", e);
        throw e;
    } finally {
        if (loadingOff) loadingOff();
    }
};
