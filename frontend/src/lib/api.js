let tokenSource = async () => null;
export const setTokenSource = (fn) => { tokenSource = fn; };

/** Turn any server error into one sentence a person can act on. */
export function errorText(status, body) {
  const d = body?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d) && d[0]?.msg) return d[0].msg.replace(/^Value error, /, "");
  if (status === 413) return "That photo is too large.";
  return "Something went wrong on our side. Try again in a minute.";
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = "GET", json, form, signal, text } = {}) {
  const token = await tokenSource();
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, signal, body: json ? JSON.stringify(json) : form });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new ApiError("You seem to be offline. Check your connection and try again.", 0);
  }
  if (text && res.ok) return res.text();
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(errorText(res.status, body), res.status);
  return body;
}
