export interface Env {
  BASIC_AUTH_USER: string;
  BASIC_AUTH_PASS: string;
}

const REALM = "put username and password";

/**
 * Compares two strings in constant time via their SHA-256 digests.
 * Hashing first keeps both operands at a fixed 32 bytes, so timingSafeEqual
 * never throws on a length mismatch and the input length is not leaked.
 */
async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);

  return crypto.subtle.timingSafeEqual(digestA, digestB);
}

/**
 * Verifies the Basic auth credentials carried in the Authorization header.
 */
async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Basic ")) {
    return false;
  }

  const encoded = authHeader.slice(6); // length of "Basic "
  let decoded: string;
  try {
    decoded = atob(encoded);
  } catch {
    // Treat a malformed base64 header as a 401 rather than letting it 500
    return false;
  }

  const separatorIndex = decoded.indexOf(":");
  if (separatorIndex === -1) {
    return false;
  }

  const username = decoded.slice(0, separatorIndex);
  const password = decoded.slice(separatorIndex + 1); // split on the first ":" only, so passwords may contain ":"

  // Evaluate both comparisons unconditionally to avoid short-circuiting
  const [userMatches, passwordMatches] = await Promise.all([
    constantTimeEqual(username, env.BASIC_AUTH_USER),
    constantTimeEqual(password, env.BASIC_AUTH_PASS),
  ]);

  return userMatches && passwordMatches;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!(await isAuthorized(request, env))) {
      return new Response("Unauthorized", {
        status: 401,
        headers: {
          "WWW-Authenticate": `Basic realm="${REALM}"`,
        },
      });
    }

    // Authenticated: proxy through to the origin
    return fetch(request);
  },
};
