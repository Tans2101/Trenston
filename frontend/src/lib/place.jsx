import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { api } from "@/lib/api";

/** Where this person is looking. Everywhere, unless they choose an area. Kept in the browser. */
const Place = createContext(null);
export const usePlace = () => useContext(Place);
const KEY = "place.v2";

function read() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    if (p === "everywhere") return p;
    return p && typeof p.lat === "number" && typeof p.lng === "number" ? p : null;
  } catch { return null; }
}

export function PlaceProvider({ children }) {
  const [place, set] = useState(() => { const p = read(); return p === "everywhere" ? null : p; });
  const [radius, setR] = useState(() => { try { return Number(localStorage.getItem("radius.v1")) || 10; } catch { return 10; } });

  const setPlace = useCallback((p) => {
    set(p);
    try { localStorage.setItem(KEY, JSON.stringify(p || "everywhere")); } catch { /* private window */ }
  }, []);
  const setRadius = useCallback((r) => { setR(r); try { localStorage.setItem("radius.v1", r); } catch { /* private window */ } }, []);

  const value = useMemo(() => ({
    place, radius, setPlace, setRadius,
    query: place ? { lat: place.lat, lng: place.lng } : {},
  }), [place, radius, setPlace, setRadius]);
  return <Place.Provider value={value}>{children}</Place.Provider>;
}

/** Ask the phone or computer where it is, then name the nearest city. */
export function locate() {
  return new Promise((done, fail) => {
    if (!navigator.geolocation) { fail(new Error("This browser can't share a location. Search for your city.")); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => api(`/places/near?lat=${coords.latitude.toFixed(3)}&lng=${coords.longitude.toFixed(3)}`).then(done, fail),
      () => fail(new Error("We couldn't get your location. Search for your city.")),
      { timeout: 10000, maximumAge: 600000 },
    );
  });
}
