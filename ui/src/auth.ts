// Kpal sign-in: Keycloak, public client "kpulse" with PKCE (like the staff launcher).
// On a laptop (vite dev) there is no Keycloak: the API runs with KPULSE_DEV_USER instead.
import { UserManager, WebStorageStateStore } from "oidc-client-ts";

const host = window.location.hostname; // pulse.kpal.adhyotlabs.in -> kpal.adhyotlabs.in
const domain = host.startsWith("pulse.") ? host.slice(6) : "kpal.localhost";
export const DEV = true; // public demo: no Kpal sign-in, the API serves everyone as a read-only guest

export const users = new UserManager({
  authority: `https://sso.${domain}/realms/kpal`,
  client_id: "kpulse",
  redirect_uri: `${window.location.origin}/`,
  post_logout_redirect_uri: `${window.location.origin}/`,
  scope: "openid profile email",
  automaticSilentRenew: true,
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
});

/** Resolves to an access token, sending the browser to Kpal sign-in when there isn't one. */
export async function signIn(): Promise<string | null> {
  if (DEV) return null;
  if (window.location.search.includes("code=")) {
    const u = await users.signinRedirectCallback();
    window.history.replaceState({}, "", (u.state as string) || "/");
  }
  const u = await users.getUser();
  if (u && !u.expired) return u.access_token;
  await users.signinRedirect({ state: window.location.pathname });
  return new Promise(() => {}); // the page is leaving for Kpal sign-in
}

export const signOut = () => users.signoutRedirect();
