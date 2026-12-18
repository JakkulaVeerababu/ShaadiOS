import { StrictMode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const client = "wedding-client";
const domain = "https://wedding.auth.ap-south-1.amazoncognito.com";
const api = "https://example.test/demo";
const storageKey = "shaadios:auth:" + client;

function idToken(nonce = "guard", seconds = 1000) {
  const payload = { aud: client, token_use: "id", exp: Math.floor(Date.now()/1000) + seconds, nonce };
  return "test." + btoa(JSON.stringify(payload)) + ".mock";
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_COGNITO_DOMAIN", domain);
  vi.stubEnv("VITE_COGNITO_CLIENT_ID", client);
  vi.stubEnv("VITE_COGNITO_REDIRECT_URI", location.origin + "/");
  vi.stubEnv("VITE_API_URL", api);
  vi.stubEnv("VITE_EVENT_ID", "wedding");
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("creates a one-time code challenge and strips callback parameters before the exchange", async () => {
  const digest = vi.fn(async () => new Uint8Array(32).buffer);
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  vi.stubGlobal("crypto", { getRandomValues, subtle: { digest } });
  const session = await import("./session");
  const url = new URL(await session.loginUrl());
  expect(url.origin).toBe(domain);
  expect(url.searchParams.get("response_type")).toBe("code");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  const transaction = JSON.parse(sessionStorage.getItem(storageKey + ":pending")!);
  expect(url.searchParams.get("state")).toBe(transaction.state);
  expect(url.searchParams.get("nonce")).toBe(transaction.nonce);
  expect(transaction.verifier.length).toBe(43);
  expect(url.href).not.toContain(transaction.verifier);
  expect(digest).toHaveBeenCalledWith("SHA-256",new TextEncoder().encode(transaction.verifier));
  history.replaceState(null, "", "/?code=example&state=" + transaction.state);
  const token = idToken(transaction.nonce);
  const stub = vi.mocked(fetch).mockResolvedValueOnce({ok:true,json:async()=>({
    id_token:token, refresh_token:"refresh", access_token:"other",
  })} as Response);
  await Promise.all([session.restoreSession(), session.restoreSession()]);
  expect(location.search).toBe("");
  expect(stub).toHaveBeenCalledTimes(1);
  expect(stub.mock.calls[0][0]).toBe(domain + "/oauth2/token");
  const body = stub.mock.calls[0][1]?.body as URLSearchParams;
  expect(body.get("code_verifier")).toBe(transaction.verifier);
  expect(session.authenticatedHeaders()).toEqual({Authorization:token});
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(1);
  expect(new URL(session.logoutUrl()).searchParams.get("logout_uri")).toBe(location.origin + "/");
  expect(sessionStorage.length).toBe(0);
});

it("refuses unsolicited callbacks and mismatched nonces", async () => {
  const session = await import("./session");
  history.replaceState(null, "", "/?code=example&state=ao");
  await expect(session.restoreSession()).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  const tx = {state:"ao", nonce:"guard", verifier:"test", created:Date.now()};
  sessionStorage.setItem(storageKey + ":pending",JSON.stringify(tx));
  history.replaceState(null, "", "/?code=example&state=ao");
  vi.mocked(fetch).mockResolvedValueOnce({ok:true,json:async()=>({id_token:idToken("bad")})} as Response);
  await expect(session.restoreSession()).rejects.toThrow();
  expect(sessionStorage.length).toBe(0);
});

it("fails closed on an expired token or partial configuration", async () => {
  sessionStorage.setItem(storageKey + ":id", idToken("guard", -1));
  const session = await import("./session");
  expect(() => session.authenticatedHeaders()).toThrow();
  vi.resetModules();
  vi.stubEnv("VITE_API_URL","http://public.example.com");
  const misconfigured = await import("./session");
  await expect(misconfigured.restoreSession()).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it("renders the role from the restricted access route before loading a wedding", async () => {
  sessionStorage.setItem(storageKey + ":id", idToken());
  vi.mocked(fetch).mockResolvedValue({ok:true,json:async()=>({eventId:"wedding",role:"usher"})} as Response);
  const { AuthGate } = await import("./Auth");
  render(<StrictMode><AuthGate>{role=><span>Role {role}</span>}</AuthGate></StrictMode>);
  await screen.findByText("Role usher");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetch).mock.calls[0][0]).toBe(api + "/events/wedding/access");
  await waitFor(() => expect(screen.getByRole("button",{name:"Sign out"})).toBeTruthy());
});

it("drops the session on a server denial and never mounts private content", async () => {
  sessionStorage.setItem(storageKey + ":id", idToken());
  vi.mocked(fetch).mockResolvedValue({ok:false,status:403,json:async()=>({})} as Response);
  const { AuthGate } = await import("./Auth");
  const child = vi.fn(()=><div>Private</div>);
  render(<AuthGate>{child}</AuthGate>);
  await screen.findByRole("alert");
  expect(child).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});

it("the local demonstration does not start Cognito or send an ID token", async () => {
  for (const key of ["DOMAIN", "CLIENT_ID", "REDIRECT_URI"]) vi.stubEnv("VITE_COGNITO_" + key, "");
  const { AuthGate } = await import("./Auth");
  const { authenticatedHeaders } = await import("./session");
  render(<AuthGate>{role=><span>Role {role}</span>}</AuthGate>);
  expect(screen.getByText("Role organizer")).toBeTruthy();
  expect(authenticatedHeaders()).toEqual({});
  expect(fetch).not.toHaveBeenCalled();
});
