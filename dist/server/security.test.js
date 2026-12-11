import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRequest, guardConfigFromEnv, hostName } from "./security.js";

const open = guardConfigFromEnv({});
const keyed = guardConfigFromEnv({ PROXY_API_KEY: "s3cret" });

test("loopback hosts pass, any other Host is refused (DNS rebinding)", () => {
    for (const host of ["localhost:3456", "127.0.0.1:3456", "[::1]:3456", "LOCALHOST"]) {
        assert.equal(checkRequest({ headers: { host } }, open).ok, true, host);
    }
    for (const host of ["evil.example:3456", "127.0.0.1.nip.io:3456", "localhost.evil.example", ""]) {
        const r = checkRequest({ headers: { host } }, open);
        assert.equal(r.ok, false, host);
    }
    assert.equal(checkRequest({ headers: {} }, open).ok, false);
});

test("requests from a web page (Origin header) are refused unless allow-listed", () => {
    const r = checkRequest({ headers: { host: "localhost:3456", origin: "https://evil.example" } }, open);
    assert.deepEqual(r.ok, false);
    const cfg = guardConfigFromEnv({ PROXY_ALLOWED_ORIGINS: "http://localhost:5173/" });
    const ok = checkRequest({ headers: { host: "localhost:3456", origin: "http://localhost:5173" } }, cfg);
    assert.deepEqual(ok, { ok: true, corsOrigin: "http://localhost:5173" });
});

test("with PROXY_API_KEY, a bearer token is required (except preflight)", () => {
    const base = { host: "127.0.0.1:3456" };
    assert.equal(checkRequest({ method: "POST", headers: base }, keyed).ok, false);
    assert.equal(checkRequest({ method: "POST", headers: { ...base, authorization: "Bearer nope" } }, keyed).ok, false);
    assert.equal(checkRequest({ method: "POST", headers: { ...base, authorization: "Bearer s3cret" } }, keyed).ok, true);
    assert.equal(checkRequest({ method: "OPTIONS", headers: base }, keyed).ok, true);
});

test("hostName strips the port", () => {
    assert.equal(hostName("[::1]:80"), "[::1]");
    assert.equal(hostName("Localhost:3456"), "localhost");
    assert.equal(hostName("::1"), "::1");
});
