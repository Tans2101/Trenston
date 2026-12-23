/** Things on a shelf, with one gap where something has just found a new home. */
export default function Shelf({ className = "" }) {
  const w = "#FFFFFF", s = "#B9C6DE", d = "#5E79A8";
  return (
    <svg viewBox="0 0 560 420" className={className} role="img" aria-label="A shelf of household things with one empty space where something was given away">
      <g>
        {/* books */}
        <rect x="24" y="78" width="26" height="112" fill={w} /><rect x="24" y="98" width="26" height="8" fill={d} />
        <rect x="54" y="62" width="20" height="128" fill={s} />
        <rect x="78" y="86" width="32" height="104" fill={w} /><rect x="86" y="104" width="16" height="30" fill={d} />
        <rect x="118" y="72" width="22" height="120" fill={s} transform="rotate(9 129 190)" />
        {/* the empty spot */}
        <rect x="190" y="70" width="112" height="118" fill="none" stroke={w} strokeWidth="2.5" strokeDasharray="7 7" />
        <text x="246" y="126" fill={w} fontSize="15" fontWeight="600" textAnchor="middle" fontFamily="Inter, sans-serif">Found a</text>
        <text x="246" y="146" fill={w} fontSize="15" fontWeight="600" textAnchor="middle" fontFamily="Inter, sans-serif">new home</text>
        {/* lamp */}
        <path d="M372 62h64l22 54H350z" fill={w} /><rect x="400" y="116" width="8" height="64" fill={s} /><rect x="376" y="180" width="56" height="10" fill={s} />
        {/* mug */}
        <path d="M478 136h46v44a10 10 0 0 1-10 10h-26a10 10 0 0 1-10-10z" fill={s} /><path d="M524 146h8a13 13 0 0 1 0 28h-8" fill="none" stroke={s} strokeWidth="7" />
        <rect x="0" y="190" width="560" height="8" fill={w} />
      </g>
      <g>
        {/* ball */}
        <circle cx="66" cy="346" r="44" fill={w} /><path d="M66 302v88M22 346h88M36 314c20 18 20 46 0 64M96 314c-20 18-20 46 0 64" fill="none" stroke={d} strokeWidth="4" />
        {/* kettle */}
        <path d="M168 390l10-66a16 16 0 0 1 16-14h44a16 16 0 0 1 16 14l10 66z" fill={s} /><path d="M184 308c0-38 64-38 64 0" fill="none" stroke={s} strokeWidth="8" />
        <path d="M254 334l28-20 6 8-30 34z" fill={s} /><circle cx="216" cy="304" r="6" fill={w} />
        {/* chair */}
        <path d="M344 238h10v152h-10zM404 318h10v72h-10z" fill={w} /><rect x="344" y="312" width="72" height="12" fill={w} /><rect x="350" y="246" width="8" height="46" fill={s} />
        {/* box of toys */}
        <rect x="452" y="330" width="92" height="60" fill={w} /><rect x="452" y="330" width="92" height="10" fill={d} />
        <circle cx="478" cy="318" r="14" fill={s} /><rect x="500" y="304" width="24" height="24" fill={s} transform="rotate(14 512 316)" />
        <rect x="0" y="390" width="560" height="8" fill={w} />
      </g>
    </svg>
  );
}
