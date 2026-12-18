/** Cognito hosted UI, OAuth authorization code flow with S256 PKCE.
 * Only API Gateway and Lambda decide if a token and role are valid. */
const domain = import.meta.env.VITE_COGNITO_DOMAIN as string | undefined;
const client = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined;
const callback = import.meta.env.VITE_COGNITO_REDIRECT_URI as string | undefined;
export const secureMode = Boolean(domain || client || callback);
const prefix = "shaadios:auth:" + client;
const transactionKey = prefix + ":pending";
const tokenKey = prefix + ":id";

function configuration() {
  const api = import.meta.env.VITE_API_URL as string | undefined;
  const uri = callback && new URL(callback);
  if (!domain || !client || !uri || !api || !domain.startsWith("https://") ||
      new URL(domain).origin !== domain || !api.startsWith("https://") ||
      uri.origin !== location.origin || uri.search || uri.hash ||
      (uri.protocol !== "https:" && uri.hostname !== "localhost")) {
    throw new Error("Check the hosted sign-in configuration.");
  }
  return { domain, client_id: client, redirect_uri: uri.href };
}

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

export async function loginUrl() {
  const { domain, client_id, redirect_uri } = configuration();
  const state = random(), nonce = random(), verifier = random();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const event = new URLSearchParams(location.search).get("event");
  sessionStorage.setItem(transactionKey, JSON.stringify({
    state, nonce, verifier, created: Date.now(), event, hash: location.hash,
  }));
  const params = new URLSearchParams({
    response_type: "code", scope: "openid email", client_id, redirect_uri, state, nonce,
    code_challenge_method: "S256", code_challenge: encode(new Uint8Array(digest)),
  });
  return domain + "/oauth2/authorize?" + params;
}

export function clearSession() {
  sessionStorage.removeItem(tokenKey);
  sessionStorage.removeItem(transactionKey);
}

export function logoutUrl() {
  clearSession();
  const { domain, client_id, redirect_uri } = configuration();
  return domain + "/logout?" + new URLSearchParams({ client_id, logout_uri: redirect_uri });
}

// These local checks are for the callback nonce and expiry UI. Never infer
// authorization by decoding a JWT here. The API verifies it on every request.
function expiry(token: string, nonce?: string) {
  if (typeof token !== "string" || token.split(".").length !== 3) return 0;
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(encoded));
    if (claims.token_use !== "id" || claims.aud !== client ||
        (nonce !== undefined && claims.nonce !== nonce) || !Number.isInteger(claims.exp)) return 0;
    return claims.exp * 1000;
  } catch { return 0; }
}

export function authenticatedHeaders(): Record<string, string> {
  if (!secureMode) return {};
  configuration();
  const token = sessionStorage.getItem(tokenKey);
  if (!token || expiry(token) <= Date.now()) {
    window.dispatchEvent(new Event("shaadios:signout"));
    throw new Error("Sign in again.");
  }
  return { Authorization: token };
}

async function restore() {
  const { domain, client_id, redirect_uri } = configuration();
  const q = new URLSearchParams(location.search);
  if (!q.has("code") && !q.has("error")) {
    const end = expiry(sessionStorage.getItem(tokenKey) ?? "");
    return end > Date.now() ? end : 0;
  }
  const saved = sessionStorage.getItem(transactionKey);
  clearSession();
  history.replaceState(null, "", location.pathname);
  if (!saved || q.has("error") || !q.get("code")) throw new Error("Sign-in was interrupted.");
  const tx = JSON.parse(saved);
  if (!tx.state || tx.state !== q.get("state") || !tx.verifier || !tx.nonce ||
      !Number.isFinite(tx.created) || Date.now() - tx.created > 600_000) {
    throw new Error("This login has expired.");
  }
  const response = await fetch(domain + "/oauth2/token", {
    method: "POST", cache: "no-store", redirect: "error", credentials: "omit",
    body: new URLSearchParams({
      grant_type: "authorization_code", client_id, redirect_uri,
      code: q.get("code")!, code_verifier: tx.verifier,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Could not complete sign-in.");
  const { id_token } = await response.json();
  const end = expiry(id_token, tx.nonce);
  if (end <= Date.now()) throw new Error("Invalid sign-in response.");
  // Never persist an access token or refresh token. The short-lived ID token
  // only lives in this tab and is removed on sign out.
  sessionStorage.setItem(tokenKey, id_token);
  const destination = new URL(redirect_uri);
  if (typeof tx.event === "string" && /^[\w-]{1,64}$/.test(tx.event)) {
    destination.searchParams.set("event", tx.event);
  }
  destination.hash = tx.hash === "#usher" ? "#usher" : "#plan";
  // EVENT_ID is selected from the query at module initialization.
  if (destination.search) {
    location.replace(destination.href);
    return 0;
  }
  history.replaceState(null, "", destination.href);
  return end;
}

// React strict mode may run effects twice. A code must be exchanged only once.
let restoring: Promise<number> | undefined;
export function restoreSession() {
  restoring ??= restore().finally(() => { restoring = undefined; });
  return restoring;
}
