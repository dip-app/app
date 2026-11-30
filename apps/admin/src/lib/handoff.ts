/**
 * Sign-in handoff from the DIP iOS app (Profile > Admin portal). The app opens `/admin/handoff/#id_token=<JWT>` in
 * its own web view with the Google ID token of the account already signed in there, because Google refuses its
 * sign-in page inside embedded web views. The token rides in the fragment, so it never reaches a server log; the
 * page strips it from the address and history before using it.
 *
 * The portal signs in to Firebase with that Google credential, so the session is an ordinary `google.com` sign-in
 * and every callable keeps its provider check. Who may use the portal is still decided by the server-owned role.
 */

/** A compact JWS: three base64url segments. Google ID tokens are ~1 KB; anything far larger is not one. */
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_TOKEN_LENGTH = 8192;

/** The ID token in a `#id_token=...` fragment, or null when the fragment has none (or something that isn't a JWT). */
export function readHandoffToken(hash: string): string | null {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!fragment) return null;
  const token = new URLSearchParams(fragment).get("id_token");
  if (!token || token.length > MAX_TOKEN_LENGTH || !JWT.test(token)) return null;
  return token;
}
