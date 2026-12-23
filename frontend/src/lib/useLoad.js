import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/** Load a path, optionally again every few seconds while the tab is open. */
export function useLoad(path, every = 0) {
  const [state, setState] = useState({ data: null, error: null });
  const current = useRef(path);
  current.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api(path);
      if (current.current === path) setState({ data, error: null });
    } catch (error) {
      // Keep what is already on screen if a background refresh fails.
      if (current.current === path) setState((s) => ({ data: s.data, error }));
    }
  }, [path]);

  useEffect(() => {
    setState({ data: null, error: null });
    reload();
    if (!every) return undefined;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, every);
    return () => clearInterval(timer);
  }, [reload, every]);

  return { ...state, reload };
}
