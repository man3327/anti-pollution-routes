export function PixelLogo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="2" width="8" height="2" fill="#ffffff" />
      <rect x="2" y="4" width="12" height="8" fill="#ffffff" />
      <rect x="2" y="12" width="2" height="2" fill="#ffffff" />
      <rect x="6" y="12" width="4" height="2" fill="#ffffff" />
      <rect x="12" y="12" width="2" height="2" fill="#ffffff" />
      <rect x="5" y="6" width="2" height="3" fill="#18181b" />
      <rect x="9" y="6" width="2" height="3" fill="#18181b" />
      <rect x="4" y="9" width="2" height="1" fill="#ff2e8b" />
      <rect x="10" y="9" width="2" height="1" fill="#ff2e8b" />
    </svg>
  );
}

export function PixelHeroScene() {
  return (
    <svg
      viewBox="0 0 760 205"
      style={{ width: '100%', maxWidth: 760, display: 'block', margin: '0 auto' }}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Left Pixel Cloud */}
      <g opacity="0.85">
        <rect x="40" y="34" width="60" height="14" fill="#ffffff" />
        <rect x="54" y="22" width="32" height="14" fill="#ffffff" />
      </g>
      {/* Right Pixel Cloud */}
      <g opacity="0.85">
        <rect x="625" y="28" width="66" height="14" fill="#ffffff" />
        <rect x="640" y="16" width="36" height="14" fill="#ffffff" />
      </g>

      {/* Pixel Heart & Sparkles */}
      <g fill="#ff2e8b">
        <rect x="148" y="42" width="6" height="6" />
        <rect x="160" y="42" width="6" height="6" />
        <rect x="142" y="48" width="30" height="6" />
        <rect x="148" y="54" width="18" height="6" />
        <rect x="154" y="60" width="6" height="6" />
        {/* Sparkle right */}
        <rect x="606" y="46" width="4" height="22" />
        <rect x="597" y="55" width="22" height="4" />
        {/* Tiny dots */}
        <rect x="242" y="92" width="5" height="5" />
        <rect x="515" y="98" width="5" height="5" />
      </g>

      {/* Left Pink Pixel Trees & Terrain */}
      <g>
        <rect x="20" y="164" width="175" height="10" fill="#18181b" />
        <rect x="28" y="156" width="158" height="10" fill="#ff2e8b" />
        <rect x="46" y="138" width="10" height="22" fill="#581c3a" />
        <rect x="92" y="142" width="8" height="18" fill="#581c3a" />
        {/* Tree 1 */}
        <rect x="22" y="92" width="58" height="48" fill="#ff2e8b" />
        <rect x="30" y="80" width="42" height="18" fill="#ff6ab0" />
        <rect x="28" y="98" width="26" height="22" fill="#ff85c0" />
        {/* Tree 2 */}
        <rect x="76" y="106" width="40" height="36" fill="#ff2e8b" />
        <rect x="82" y="98" width="26" height="16" fill="#ff85c0" />
        {/* Bush */}
        <rect x="122" y="136" width="38" height="22" fill="#ff4fa3" />
      </g>

      {/* Right Pink Pixel Hill & Flag */}
      <g>
        <rect x="565" y="164" width="175" height="10" fill="#18181b" />
        <rect x="572" y="156" width="160" height="10" fill="#ff2e8b" />
        <rect x="615" y="130" width="86" height="28" fill="#ff4fa3" />
        <rect x="632" y="112" width="52" height="20" fill="#ff2e8b" />
        <rect x="646" y="98" width="24" height="16" fill="#ff85c0" />
        {/* Flagpole */}
        <rect x="656" y="68" width="4" height="32" fill="#18181b" />
        <rect x="660" y="70" width="22" height="12" fill="#ff2e8b" />
      </g>

      {/* Center Mascot: Cute Pixel Air-Spirit ("Aero") */}
      <g transform="translate(324, 34)">
        {/* Speech bubble */}
        <rect x="108" y="2" width="46" height="34" fill="#ffffff" stroke="#18181b" strokeWidth="3" />
        <rect x="100" y="16" width="10" height="6" fill="#ffffff" />
        <rect x="121" y="11" width="6" height="6" fill="#ff2e8b" />
        <rect x="135" y="11" width="6" height="6" fill="#ff2e8b" />
        <rect x="118" y="17" width="26" height="6" fill="#ff2e8b" />
        <rect x="123" y="23" width="16" height="5" fill="#ff2e8b" />
        <rect x="128" y="28" width="6" height="4" fill="#ff2e8b" />

        {/* Shadow under sprite */}
        <ellipse cx="52" cy="146" rx="44" ry="8" fill="#ff2e8b" opacity="0.22" />

        {/* Ghost/Cloud Pixel Outline */}
        <rect x="26" y="12" width="52" height="6" fill="#18181b" />
        <rect x="14" y="18" width="12" height="6" fill="#18181b" />
        <rect x="78" y="18" width="12" height="6" fill="#18181b" />
        <rect x="8" y="24" width="6" height="84" fill="#18181b" />
        <rect x="90" y="24" width="6" height="84" fill="#18181b" />
        <rect x="14" y="108" width="12" height="6" fill="#18181b" />
        <rect x="26" y="114" width="16" height="6" fill="#18181b" />
        <rect x="42" y="108" width="20" height="6" fill="#18181b" />
        <rect x="62" y="114" width="16" height="6" fill="#18181b" />
        <rect x="78" y="108" width="12" height="6" fill="#18181b" />

        {/* Body Fill */}
        <rect x="26" y="18" width="52" height="6" fill="#ffffff" />
        <rect x="14" y="24" width="76" height="84" fill="#ffffff" />
        <rect x="26" y="108" width="16" height="6" fill="#ffffff" />
        <rect x="62" y="108" width="16" height="6" fill="#ffffff" />

        {/* Big Cute Pixel Eyes */}
        <rect x="28" y="54" width="16" height="24" fill="#18181b" />
        <rect x="60" y="54" width="16" height="24" fill="#18181b" />
        {/* Eye Sparkles */}
        <rect x="31" y="57" width="6" height="6" fill="#ffffff" />
        <rect x="63" y="57" width="6" height="6" fill="#ffffff" />
        <rect x="38" y="70" width="4" height="4" fill="#ff2e8b" />
        <rect x="70" y="70" width="4" height="4" fill="#ff2e8b" />

        {/* Rosy Pixel Cheeks */}
        <rect x="18" y="78" width="10" height="6" fill="#ff85c0" />
        <rect x="76" y="78" width="10" height="6" fill="#ff85c0" />
      </g>

      {/* Pixel Wave Horizon Transition */}
      <g fill="#ff2e8b">
        <rect x="0" y="192" width="760" height="16" />
        <rect x="30" y="184" width="55" height="10" />
        <rect x="120" y="180" width="90" height="14" />
        <rect x="250" y="186" width="70" height="10" />
        <rect x="355" y="180" width="85" height="14" />
        <rect x="480" y="185" width="75" height="10" />
        <rect x="595" y="180" width="95" height="14" />
      </g>
    </svg>
  );
}
