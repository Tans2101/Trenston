/** Things on two shelves, each with a tag naming who it's for. */
function For({ x, y, turn = 0, name }) {
  const w = name.length * 9 + 22;
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d="M0 0v13" stroke="#0A0A0A" strokeWidth="1.6" />
      <rect x={-w / 2} y="13" width={w} height="27" rx="4" fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="1.8" />
      <text x="0" y="32" fill="#0A0A0A" fontSize="15" fontWeight="600" textAnchor="middle" fontFamily="Inter, sans-serif">{name}</text>
    </g>
  );
}

export default function Shelf({ className = "" }) {
  const n = "#0B2A5B", k = "#0A0A0A", m = "#8EA3C7", y = "#F2C94C";
  return (
    <svg viewBox="0 0 560 420" className={className} role="img" aria-label="Household things on two shelves, each with a name tag for the person it is going to">
      <rect x="24" y="78" width="26" height="112" fill={n} /><rect x="24" y="98" width="26" height="8" fill={y} />
      <rect x="54" y="62" width="20" height="128" fill={k} />
      <rect x="78" y="86" width="32" height="104" fill={m} /><rect x="86" y="104" width="16" height="30" fill="#fff" />
      <rect x="118" y="72" width="22" height="120" fill={n} transform="rotate(9 129 190)" />
      <rect x="196" y="84" width="104" height="106" rx="6" fill={k} /><rect x="206" y="94" width="66" height="70" rx="3" fill={m} /><circle cx="286" cy="108" r="5" fill={y} /><circle cx="286" cy="128" r="5" fill="#fff" /><path d="M232 84l-16-30M256 84l18-26" stroke={k} strokeWidth="4" />
      <path d="M372 62h64l22 54H350z" fill={y} /><rect x="400" y="116" width="8" height="64" fill={k} /><rect x="376" y="180" width="56" height="10" fill={k} />
      <path d="M478 136h46v44a10 10 0 0 1-10 10h-26a10 10 0 0 1-10-10z" fill={n} /><path d="M524 146h8a13 13 0 0 1 0 28h-8" fill="none" stroke={n} strokeWidth="7" />
      <rect x="0" y="190" width="560" height="7" fill={k} />
      <circle cx="66" cy="346" r="44" fill={y} /><path d="M66 302v88M22 346h88M36 314c20 18 20 46 0 64M96 314c-20 18-20 46 0 64" fill="none" stroke={k} strokeWidth="3.5" />
      <path d="M168 390l10-66a16 16 0 0 1 16-14h44a16 16 0 0 1 16 14l10 66z" fill={n} /><path d="M184 308c0-38 64-38 64 0" fill="none" stroke={n} strokeWidth="8" /><path d="M254 334l28-20 6 8-30 34z" fill={n} /><circle cx="216" cy="304" r="6" fill={k} />
      <path d="M344 238h10v152h-10zM404 318h10v72h-10z" fill={k} /><rect x="344" y="312" width="72" height="12" fill={k} /><rect x="350" y="246" width="8" height="46" fill={m} />
      <rect x="452" y="330" width="92" height="60" fill={m} /><rect x="452" y="330" width="92" height="10" fill={n} /><circle cx="478" cy="318" r="14" fill={y} /><rect x="500" y="304" width="24" height="24" fill={k} transform="rotate(14 512 316)" />
      <rect x="0" y="390" width="560" height="7" fill={k} />
      <For x={64} y={118} turn={-5} name="for Leo" /><For x={446} y={108} turn={6} name="for Lola" /><For x={216} y={334} turn={-4} name="for Mia" /><For x={404} y={330} turn={5} name="for Ben" /><For x={500} y={344} turn={-3} name="for Kuya" />
    </svg>
  );
}
