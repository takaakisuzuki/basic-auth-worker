export interface Env {
  BASIC_AUTH_USER: string;
  BASIC_AUTH_PASS: string;
}

const REALM = "put username and password";

/**
 * 文字列を SHA-256 ダイジェスト経由で定数時間比較する。
 * ダイジェストにすることで長さが常に 32 バイトに揃うため、
 * timingSafeEqual が長さ不一致で例外を投げず、入力長も漏れない。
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
 * Authorization ヘッダーから Basic 認証の資格情報を検証する
 */
async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Basic ")) {
    return false;
  }

  const encoded = authHeader.slice(6); // "Basic " の後ろ
  let decoded: string;
  try {
    decoded = atob(encoded);
  } catch {
    // base64 として不正なヘッダーは 500 ではなく 401 として扱う
    return false;
  }

  const separatorIndex = decoded.indexOf(":");
  if (separatorIndex === -1) {
    return false;
  }

  const username = decoded.slice(0, separatorIndex);
  const password = decoded.slice(separatorIndex + 1); // パスワードに ":" が含まれるケースに対応

  // 短絡評価を避けるため、両方の比較を必ず実行する
  const [userMatches, passwordMatches] = await Promise.all([
    constantTimeEqual(username, env.BASIC_AUTH_USER),
    constantTimeEqual(password, env.BASIC_AUTH_PASS),
  ]);

  return userMatches && passwordMatches;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Basic 認証チェック
    if (!(await isAuthorized(request, env))) {
      return new Response("Unauthorized", {
        status: 401,
        headers: {
          "WWW-Authenticate": `Basic realm="${REALM}"`,
        },
      });
    }

    // 認証通過後はオリジンへプロキシ
    return fetch(request);
  },
};
