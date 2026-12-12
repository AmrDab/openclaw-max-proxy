/**
 * Request guard for the local proxy.
 *
 * Every chat request runs the Claude CLI on this machine, so the server must only answer local, non-browser
 * clients that the user chose:
 *  - Host must be a loopback name (or one listed in PROXY_ALLOWED_HOSTS): stops DNS-rebinding pages.
 *  - A request with an Origin header (i.e. from a web page) is refused unless that origin is listed in
 *    PROXY_ALLOWED_ORIGINS: stops drive-by requests from any site the user visits. No CORS headers are sent
 *    for other origins, so the browser also blocks reading responses.
 *  - When PROXY_API_KEY is set, requests must send it as "Authorization: Bearer <key>": stops other local
 *    users and processes.
 */
import { timingSafeEqual } from "node:crypto";

                              
                    
                           
                             
 

                               
                    
                                                           
 

                         
                                       
                                                                   

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]", "::1"];

function list(value                    )           {
    return (value ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
}

export function guardConfigFromEnv(env                    = process.env)              {
    return {
        apiKey: env.PROXY_API_KEY || undefined,
        allowedHosts: [...LOOPBACK_HOSTS, ...list(env.PROXY_ALLOWED_HOSTS)],
        allowedOrigins: list(env.PROXY_ALLOWED_ORIGINS).map((o) => o.replace(/\/+$/, "")),
    };
}

function header(req              , name        )                     {
    const v = req.headers[name];
    return Array.isArray(v) ? v[0] : v;
}

/** Host header without its port, lower case ("[::1]:3456" -> "[::1]", "localhost:3456" -> "localhost"). */
export function hostName(host        )         {
    const h = host.trim().toLowerCase();
    if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1);
    const i = h.lastIndexOf(":");
    return i > -1 && h.indexOf(":") === i ? h.slice(0, i) : h;
}

function sameSecret(a        , b        )          {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
}

export function checkRequest(req              , cfg             )              {
    const host = header(req, "host");
    if (!host || !cfg.allowedHosts.includes(hostName(host))) {
        return { ok: false, status: 421, code: "host_not_allowed", message: "Host not allowed (local requests only)" };
    }

    const origin = header(req, "origin");
    let corsOrigin                    ;
    if (origin !== undefined) {
        const o = origin.toLowerCase().replace(/\/+$/, "");
        if (!cfg.allowedOrigins.includes(o)) {
            return { ok: false, status: 403, code: "origin_not_allowed", message: "Browser origin not allowed" };
        }
        corsOrigin = origin;
    }

    // Preflight carries no Authorization header; the real request is checked below.
    if (cfg.apiKey && req.method !== "OPTIONS") {
        const auth = header(req, "authorization") ?? "";
        const m = /^Bearer\s+(.+)$/i.exec(auth);
        if (!m || !sameSecret(m[1].trim(), cfg.apiKey)) {
            return { ok: false, status: 401, code: "invalid_api_key", message: "Missing or invalid API key" };
        }
    }

    return { ok: true, corsOrigin };
}
