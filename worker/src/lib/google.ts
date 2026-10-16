import { base64UrlDecode } from './crypto';
import { badRequest } from './http';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
}

export function buildGoogleAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const u = new URL(GOOGLE_AUTH_URL);
  u.searchParams.set('client_id', params.clientId);
  u.searchParams.set('redirect_uri', params.redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid email profile');
  u.searchParams.set('state', params.state);
  u.searchParams.set('nonce', params.nonce);
  u.searchParams.set('code_challenge', params.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('prompt', 'select_account');
  return u.toString();
}

/**
 * Intercambia el código por tokens y valida el id_token.
 * El id_token llega directamente del token endpoint de Google por TLS, por lo que
 * (OIDC Core §3.1.3.7) la validación TLS sustituye a la verificación de firma; aun así
 * se validan iss, aud, exp, nonce y email_verified.
 */
export async function exchangeGoogleCode(params: {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  expectedNonce: string;
  fetchImpl?: typeof fetch;
}): Promise<GoogleIdentity> {
  const doFetch = params.fetchImpl ?? fetch;
  const res = await doFetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: params.codeVerifier,
    }),
  });
  if (!res.ok) {
    console.error('[google] token exchange failed', res.status, await res.text().catch(() => ''));
    throw badRequest('OAUTH_EXCHANGE_FAILED', 'No se pudo completar el inicio de sesión con Google');
  }
  const tokens = (await res.json()) as { id_token?: string };
  if (!tokens.id_token) throw badRequest('OAUTH_NO_ID_TOKEN', 'Respuesta de Google inválida');
  return validateIdToken(tokens.id_token, params.clientId, params.expectedNonce);
}

export function validateIdToken(idToken: string, clientId: string, expectedNonce: string): GoogleIdentity {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw badRequest('OAUTH_BAD_TOKEN', 'Token de Google inválido');
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));
  } catch {
    throw badRequest('OAUTH_BAD_TOKEN', 'Token de Google inválido');
  }
  const now = Math.floor(Date.now() / 1000);
  if (!GOOGLE_ISSUERS.has(String(claims.iss))) throw badRequest('OAUTH_BAD_ISS', 'Emisor inválido');
  const aud = claims.aud;
  if (!(aud === clientId || (Array.isArray(aud) && aud.includes(clientId)))) {
    throw badRequest('OAUTH_BAD_AUD', 'Audiencia inválida');
  }
  if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw badRequest('OAUTH_EXPIRED', 'Token expirado');
  if (claims.nonce !== expectedNonce) throw badRequest('OAUTH_BAD_NONCE', 'Nonce inválido');
  if (claims.email_verified !== true && claims.email_verified !== 'true') {
    throw badRequest('OAUTH_EMAIL_UNVERIFIED', 'El email de Google no está verificado');
  }
  if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') {
    throw badRequest('OAUTH_BAD_TOKEN', 'Token de Google incompleto');
  }
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    name: typeof claims.name === 'string' ? claims.name : null,
    picture: typeof claims.picture === 'string' ? claims.picture : null,
  };
}
