import { LuCodeXml, LuLayers, LuRocket } from "react-icons/lu";

const diamond = "M-200 -10 -19 -103 Q0 -112 19 -103 L200 -10 Q220 0 200 10 L19 103 Q0 112 -19 103 L-200 10 Q-220 0 -200 -10Z";
const edge = "M-210 0 Q-210 5 -200 10 L-19 103 Q0 112 19 103 L200 10 Q210 5 210 0";
const shell = edge + " V24 Q210 29 200 34 L19 127 Q0 136 -19 127 L-200 34 Q-210 29 -210 24Z";

// One bank of printed traces, mirrored around the processor.
const traces = [
  "M0 67 140 139 H202 L370 226",
  "M0 77 135 146 H194 L332 217",
  "M0 86 131 153 H184 L259 192",
  "M0 95 127 160 H174 L315 232",
  "M0 103 122 166 H160 L218 196 V235",
  "M0 111 117 173 H141 L282 246",
  "M90 61 231 133 H346",
  "M104 60 234 126 H320 L458 197",
  "M120 60 236 119 H337 L431 167",
  "M165 74 241 112 H297 L384 67",
  "M171 68 243 105 H285 L420 35",
  "M182 65 246 98 H274 L379 44",
  "M192 62 252 91 H261 L327 57",
];

function Traces() {
  return <>
    {traces.map((path, index) => (
      <path key={path} d={path} stroke={index % 4 ? "#4bc7a3" : "#98f4ba"}
        opacity={index % 4 ? 0.23 : 0.62} strokeWidth={index % 4 ? 0.9 : 1.5} />
    ))}
    {[[259,192],[346,133],[327,57],[194,146],[117,173],[285,105],[141,173]].map(([x,y],i) =>
      <circle key={i} cx={x} cy={y} r={i % 3 ? 2 : 3} fill="#a2ffca" opacity={i % 3 ? 0.5 : 1} />)}
  </>;
}

function Plate({ top, y }: { top: boolean; y: number }) {
  return (
    <g transform={"translate(0 " + y + ")"}>
      <use href="#cf-face" y="33" fill="#020b0a" />
      <use href="#cf-edge" y="30" stroke="#11f5b3" strokeWidth="11" filter="url(#cf-bloom)" />
      <use href="#cf-edge" y="29" stroke="#8effd9" strokeWidth="2" />
      <path d={shell} fill="url(#cf-edge-light)" stroke="url(#cf-lip)" />
      {[5, 8, 17, 20, 24].map(i =>
        <use key={i} href="#cf-edge" y={i} stroke="url(#cf-lip)" opacity={i === 24 ? .95 : .29}/>)}
      <use href="#cf-edge" y="13" stroke="#54ffc0" opacity=".42" strokeWidth="2"/>
      <use href="#cf-face" fill={top ? "url(#cf-top)" : "url(#cf-tray)"} stroke="url(#cf-lip)" strokeWidth="2"/>
      <use href="#cf-face" fill="url(#cf-weave)" />
      <use href="#cf-face" transform="scale(.957)" stroke="#d0ffe8" strokeOpacity=".68"/>
      <use href="#cf-face" transform="scale(.92)" stroke="#85efc1" strokeOpacity=".45"/>
      {!top && <>
        <use href="#cf-face" transform="scale(.8)" stroke="#72ffc9" strokeWidth="6" filter="url(#cf-bloom)" />
        <use href="#cf-face" transform="scale(.85)" stroke="#84ffdc" strokeWidth="2" />
      </>}
      {[-1,1].map(n => (
        <g key={n} transform={"scale(" + n + " 1)"}>
          <path d="M17 105 88 68 M140 42 197 12" stroke="white" strokeWidth="1.5"/>
          <path d="M24 122 90 88 M150 57 197 33" stroke="#84ffff" strokeWidth="1" />
          <g transform="matrix(1 -.514 0 1 43 141)">
            {Array.from({ length: 26 }, (_, i) => (
              <path key={i} d={"M" + i*4 + " -2v7"} strokeWidth={i%6 ? 1 : 2.5}
                stroke={i%6 ? "#0b4c47" : "#beffda"} />
            ))}
          </g>
          <path d="M192 24 171 35 M155 43 147 47" stroke="#c6fff0" strokeWidth="3" />
          <circle cx="195" cy="12" r="17" fill="url(#cf-star)"/>
        </g>
      ))}
      <circle cy="108" r="26" fill="url(#cf-star)" />
    </g>
  );
}

export default function ForgeArt({ slide }: { slide: number }) {
  const Emblem = [LuCodeXml, LuLayers, LuRocket][slide];
  return (
    <svg className="forge-core" viewBox="0 0 720 610" aria-hidden="true" fill="none">
      <defs>
        <path id="cf-face" d={diamond}/>
        <path id="cf-edge" d={edge}/>
        <filter id="cf-bloom" x="-40%" y="-70%" width="180%" height="240%">
          <feGaussianBlur stdDeviation="8"/>
        </filter>
        <linearGradient id="cf-top" x2=".85" y2="1">
          <stop stopColor="#afffa6"/><stop offset=".29" stopColor="#2c9366"/>
          <stop offset=".53" stopColor="#0e5146"/><stop offset=".77" stopColor="#157561"/>
          <stop offset="1" stopColor="#84ffea"/>
        </linearGradient>
        <linearGradient id="cf-tray" x2="0" y2="1">
          <stop stopColor="#09291f"/><stop offset=".47" stopColor="#105643"/>
          <stop offset=".78" stopColor="#0b352e"/><stop offset="1" stopColor="#42e7b0"/>
        </linearGradient>
        <linearGradient id="cf-edge-light">
          <stop stopColor="#eeffdb"/><stop offset=".018" stopColor="#37e491"/>
          <stop offset=".09" stopColor="#125c46"/><stop offset=".35" stopColor="#093d36"/>
          <stop offset=".47" stopColor="#269f7a"/><stop offset=".5" stopColor="#a8ffd9"/>
          <stop offset=".54" stopColor="#118a77"/><stop offset=".62" stopColor="#0b5550"/>
          <stop offset=".89" stopColor="#042024"/><stop offset=".98" stopColor="#23b2a6"/>
          <stop offset="1" stopColor="#c6ffff"/>
        </linearGradient>
        <linearGradient id="cf-lip">
          <stop stopColor="#e2ffd5"/><stop offset=".2" stopColor="#8cf99d"/>
          <stop offset=".5" stopColor="#d6fff0"/><stop offset=".75" stopColor="#28d6ab"/>
          <stop offset="1" stopColor="#a4ffff"/>
        </linearGradient>
        <radialGradient id="cf-star">
          <stop stopColor="#fff"/><stop offset=".13" stopColor="#ccffcf"/>
          <stop offset=".4" stopColor="#41fec6" stopOpacity=".6"/>
          <stop offset="1" stopColor="#54ffd0" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="cf-halo">
          <stop stopColor="#05ea9d" stopOpacity=".68"/>
          <stop offset="1" stopColor="#09ab81" stopOpacity="0"/>
        </radialGradient>
        <pattern id="cf-weave" width="18" height="9.25" patternUnits="userSpaceOnUse">
          <path d="M0 0 18 9.25 M18 0 0 9.25" stroke="#aeffdb" strokeWidth=".5" strokeOpacity=".25"/>
          <circle r=".85" fill="#e3ffe7" opacity=".52"/>
        </pattern>
        <g id="cf-bank"><Traces /></g>
        <g id="cf-flare">
          <circle r="17" fill="url(#cf-star)" />
          <path d="M-26 0 -2 -1 0 -11 2 -1 26 0 2 1 0 11 -2 1Z" fill="#e1ffed"/>
        </g>
      </defs>
      <g transform="translate(360 293)">
        <ellipse rx="374" ry="282" fill="url(#cf-halo)" opacity=".47" />
        <g transform="translate(0 57)">
          <ellipse rx="345" ry="169" stroke="#6cdeb5" strokeDasharray="3 9" opacity=".44"/>
          <ellipse rx="294" ry="149" stroke="#84d8b6" opacity=".23"/>
          <ellipse rx="286" ry="145" stroke="#86dcb0" strokeWidth="3" strokeDasharray="1 10" opacity=".38"/>
          <use href="#cf-bank" />
          <use href="#cf-bank" transform="scale(-1 1)" />
          <use href="#cf-bank" transform="scale(1 -1)" />
          <use href="#cf-bank" transform="scale(-1 -1)" />
        </g>
        {Array.from({ length: 74 }, (_, i) => {
          const x = ((i * 127 + i*i * 31) % 713) - 356;
          const y = ((i * 163) % 525) - 257;
          return <circle key={i} cx={x} cy={y} r={i % 4 === 0 ? 1.9 : 1}
            opacity={.2 + i % 5 * .15} fill="#a1ffc3" />;
        })}
        {[-1,1].map(n => <g key={n} transform={"scale(" + n + " 1)"}>
          <path d="M207 -160V112 M0 -240V250 M267 -74V101 M128 -201V125"
            stroke="#a1f6c9" opacity=".47" strokeDasharray="2 6"/>
          <path d="M206 -149V-83 M267 -56V4 M128 -182V-77" stroke="#64f6c6" opacity=".42" />
          <circle cx="207" cy="-160" r="3" fill="#c4ffae" />
          <circle cx="267" cy="101" r="4" stroke="#99ffc5" />
          <circle cx="128" cy="-201" r="2.5" stroke="#a5ffc0" />
        </g>)}
        <use href="#cf-flare" x="-267" y="-59" />
        <use href="#cf-flare" x="259" y="249" />
        <use href="#cf-flare" x="207" y="-160" />
        <ellipse cy="136" rx="277" ry="137" fill="url(#cf-halo)"/>
        <g className="forge-plates">
          {[92, 27, -38, -103].map(y => <Plate key={y} y={y} top={y === -103} />)}
          <g transform="translate(0 -103)">
            <use href="#cf-face" transform="scale(.79)" fill="#042d27" fillOpacity=".78" stroke="#a1ffbf"/>
            <use href="#cf-face" transform="scale(.74)" stroke="#77e9c3" strokeDasharray="2 7" />
            <g transform="scale(1 .71) rotate(-8)" className="forge-symbol" key={slide}>
              <Emblem x="-74" y="-74" size={148} color="#9fff71" strokeWidth="2.3" filter="url(#cf-bloom)" />
              <Emblem x="-74" y="-74" size={148} color="#d6ffa2" strokeWidth="1.95" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
