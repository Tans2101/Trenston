import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/** Answers seen recently, so going back shows the same page at once while it refreshes. */
const seen = new Map();
export const forget = () => seen.clear();
export const remembered = (key) => seen.get(key);
export function remember(key, value) {
  seen.delete(key);
  seen.set(key, value);
  if (seen.size > 40) seen.delete(seen.keys().next().value);
}

/** Load a path, optionally again every few seconds while the tab is open. Forms pass keep = false, so they never start from an old copy. */
export function useLoad(path, every = 0, keep = true) {
  const old = (p) => (keep ? remembered(p) ?? null : null);
  const [state, setState] = useState(() => ({ path, data: old(path), error: null }));
  const current = useRef(path);

  current.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api(path);
      if (keep) remember(path, data);
      if (current.current === path) setState({ path, data, error: null });
    } catch (error) {
      if (error.status === 404) seen.delete(path);
      // Keep what is already on screen if a background refresh fails.
      if (current.current === path) setState((s) => ({ path, data: s.path === path ? s.data : null, error }));
    }
  }, [path, keep]);

  useEffect(() => {
    setState({ path, data: old(path), error: null });
    reload();
    if (!every) return undefined;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, every);
    return () => clearInterval(timer);
  }, [reload, every, path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Never show one page's answer under another page's address, even for a moment.
  const mine = state.path === path;
  return { data: mine ? state.data : old(path), error: mine ? state.error : null, reload };
}
