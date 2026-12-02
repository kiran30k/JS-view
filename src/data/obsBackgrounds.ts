import type { BackgroundItem } from '../types/jsview';

function svgUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

export const CURATED_OBS_BACKGROUNDS: BackgroundItem[] = [
  // A. WORSHIP BACKGROUNDS
  {
    id: 101,
    name: 'Soft Worship Glow',
    category: 'worship',
    value: 'radial-gradient(circle at 50% 25%, #3B1D5A 0%, #161029 55%, #090C14 100%)',
    is_builtin: 1,
  },
  {
    id: 102,
    name: 'Dark Green Worship',
    category: 'worship',
    value: 'linear-gradient(135deg, #061A14 0%, #0D3B2E 50%, #081512 100%)',
    is_builtin: 1,
  },
  {
    id: 103,
    name: 'Deep Blue Worship',
    category: 'worship',
    value: 'linear-gradient(135deg, #071327 0%, #103263 55%, #091224 100%)',
    is_builtin: 1,
  },
  {
    id: 104,
    name: 'Royal Purple Worship',
    category: 'worship',
    value: 'linear-gradient(135deg, #1B0B2E 0%, #4A1C6B 52%, #120821 100%)',
    is_builtin: 1,
  },
  {
    id: 105,
    name: 'Golden Worship Radiance',
    category: 'worship',
    value: 'radial-gradient(circle at 50% 30%, #6E4B15 0%, #2B1D0A 55%, #0D0905 100%)',
    is_builtin: 1,
  },
  {
    id: 106,
    name: 'Elegant Warm Sanctuary',
    category: 'worship',
    value: 'linear-gradient(160deg, #2C3545 0%, #1E2533 55%, #121722 100%)',
    is_builtin: 1,
  },

  // B. BIBLE VERSE BACKGROUNDS (Artistic SVG Scenes)
  {
    id: 201,
    name: 'Open Bible — Soft Lighting',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><radialGradient id="g" cx="50%" cy="42%" r="60%"><stop offset="0%" stop-color="#8A6228" stop-opacity="0.55"/><stop offset="60%" stop-color="#1A1510"/><stop offset="100%" stop-color="#090807"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><path d="M520 760 Q740 690 960 740 Q1180 690 1400 760 L1440 860 Q1200 800 960 850 Q720 800 480 860 Z" fill="#2B2118" stroke="#D4A853" stroke-opacity="0.35" stroke-width="3"/><line x1="960" y1="740" x2="960" y2="850" stroke="#D4A853" stroke-opacity="0.4" stroke-width="3"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 202,
    name: 'Bible on Wooden Table',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1E140E"/><stop offset="65%" stop-color="#332014"/><stop offset="100%" stop-color="#140C08"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#bg)"/><rect x="0" y="720" width="1920" height="360" fill="#2A190F"/><rect x="660" y="650" width="600" height="110" rx="14" fill="#3D2618" stroke="#C59B57" stroke-opacity="0.45" stroke-width="3"/><circle cx="960" cy="420" r="340" fill="#D4A853" fill-opacity="0.08"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 203,
    name: 'Sunrise Over Mountains',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0F1C33"/><stop offset="55%" stop-color="#4A2C40"/><stop offset="100%" stop-color="#B86B35"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#sky)"/><circle cx="960" cy="640" r="180" fill="#F4B860" fill-opacity="0.35"/><path d="M0 860 L420 560 L780 760 L1220 490 L1620 740 L1920 600 L1920 1080 L0 1080 Z" fill="#131926" fill-opacity="0.9"/><path d="M0 940 L560 690 L980 860 L1460 660 L1920 860 L1920 1080 L0 1080 Z" fill="#0A0E17"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 204,
    name: 'Clouds with Sunlight',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0E2439"/><stop offset="50%" stop-color="#1E466E"/><stop offset="100%" stop-color="#102030"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#s)"/><circle cx="1350" cy="260" r="260" fill="#FFE0A3" fill-opacity="0.16"/><ellipse cx="480" cy="760" rx="520" ry="140" fill="#FFFFFF" fill-opacity="0.06"/><ellipse cx="1220" cy="820" rx="640" ry="160" fill="#FFFFFF" fill-opacity="0.07"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 205,
    name: 'Nature & Greenery',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0B2219"/><stop offset="60%" stop-color="#14402E"/><stop offset="100%" stop-color="#07150F"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#n)"/><circle cx="420" cy="240" r="280" fill="#6EE7B7" fill-opacity="0.07"/><path d="M0 860 Q480 740 960 850 T1920 820 L1920 1080 L0 1080 Z" fill="#091D14"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 206,
    name: 'Calm Landscape Horizon',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0B192C"/><stop offset="50%" stop-color="#1D3557"/><stop offset="100%" stop-color="#0F172A"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#c)"/><rect x="0" y="720" width="1920" height="360" fill="#08121E"/><line x1="0" y1="720" x2="1920" y2="720" stroke="#93C5FD" stroke-opacity="0.2" stroke-width="2"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 207,
    name: 'Cross Silhouette with Sunrise',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><radialGradient id="cr" cx="50%" cy="55%" r="55%"><stop offset="0%" stop-color="#D97706" stop-opacity="0.45"/><stop offset="55%" stop-color="#2A1424"/><stop offset="100%" stop-color="#090B12"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#cr)"/><path d="M0 850 Q960 760 1920 860 L1920 1080 L0 1080 Z" fill="#0A0A10"/><rect x="938" y="250" width="44" height="580" rx="6" fill="#0A0A10"/><rect x="800" y="380" width="320" height="42" rx="6" fill="#0A0A10"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 208,
    name: 'Soft Blurred Church Interior',
    category: 'bible',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><linearGradient id="ci" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#141118"/><stop offset="100%" stop-color="#090B10"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#ci)"/><path d="M760 880 L760 420 Q960 180 1160 420 L1160 880 Z" fill="#F59E0B" fill-opacity="0.08"/><path d="M400 880 L400 480 Q520 300 640 480 L640 880 Z" fill="#60A5FA" fill-opacity="0.06"/><path d="M1280 880 L1280 480 Q1400 300 1520 480 L1520 880 Z" fill="#60A5FA" fill-opacity="0.06"/></svg>`),
    is_builtin: 1,
  },

  // C. SONG LYRICS BACKGROUNDS
  {
    id: 301,
    name: 'Dark Minimal Studio',
    category: 'lyrics',
    value: 'linear-gradient(180deg, #0D111A 0%, #07090F 100%)',
    is_builtin: 1,
  },
  {
    id: 302,
    name: 'Subtle Abstract Midnight',
    category: 'lyrics',
    value: 'radial-gradient(ellipse at top right, #1E293B 0%, #0B0F17 65%)',
    is_builtin: 1,
  },
  {
    id: 303,
    name: 'Soft Light Rays',
    category: 'lyrics',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#0B101B"/><polygon points="960,-50 380,1080 760,1080" fill="#FFFFFF" fill-opacity="0.03"/><polygon points="960,-50 1140,1080 1540,1080" fill="#FFFFFF" fill-opacity="0.03"/><polygon points="960,-50 760,1080 1140,1080" fill="#FBBF24" fill-opacity="0.04"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 304,
    name: 'Elegant Warm Bokeh',
    category: 'lyrics',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#0B0E17"/><circle cx="320" cy="240" r="95" fill="#D4A853" fill-opacity="0.09"/><circle cx="1560" cy="300" r="130" fill="#9E3424" fill-opacity="0.12"/><circle cx="1320" cy="780" r="110" fill="#D4A853" fill-opacity="0.08"/><circle cx="540" cy="820" r="140" fill="#3B82F6" fill-opacity="0.07"/><circle cx="960" cy="480" r="180" fill="#D4A853" fill-opacity="0.04"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 305,
    name: 'Dark Green & Gold',
    category: 'lyrics',
    value: 'linear-gradient(135deg, #061A14 0%, #10352A 50%, #2C220D 100%)',
    is_builtin: 1,
  },
  {
    id: 306,
    name: 'Deep Blue & Crisp White',
    category: 'lyrics',
    value: 'linear-gradient(135deg, #0A192F 0%, #172A45 60%, #1F3A60 100%)',
    is_builtin: 1,
  },

  // D. SPECIAL CHURCH PROGRAMME BACKGROUNDS
  {
    id: 401,
    name: 'Sunday Worship Service',
    category: 'programme',
    value: 'linear-gradient(135deg, #1E0D14 0%, #581822 50%, #111827 100%)',
    is_builtin: 1,
  },
  {
    id: 402,
    name: 'Prayer Meeting Calm',
    category: 'programme',
    value: 'linear-gradient(135deg, #0B192C 0%, #16304B 55%, #09111E 100%)',
    is_builtin: 1,
  },
  {
    id: 403,
    name: 'Youth Meeting Pulse',
    category: 'programme',
    value: 'linear-gradient(135deg, #120B2E 0%, #2E1A6B 50%, #0D253F 100%)',
    is_builtin: 1,
  },
  {
    id: 404,
    name: 'Christmas Starlight',
    category: 'programme',
    value: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><defs><radialGradient id="xm" cx="50%" cy="22%" r="65%"><stop offset="0%" stop-color="#D4A853" stop-opacity="0.3"/><stop offset="60%" stop-color="#1E0C10"/><stop offset="100%" stop-color="#09080C"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#xm)"/><path d="M960 110 L980 200 L1070 220 L980 240 L960 330 L940 240 L850 220 L940 200 Z" fill="#FDE68A" fill-opacity="0.5"/></svg>`),
    is_builtin: 1,
  },
  {
    id: 405,
    name: 'Easter Resurrection Dawn',
    category: 'programme',
    value: 'linear-gradient(160deg, #1E1B4B 0%, #4C1D95 45%, #78350F 100%)',
    is_builtin: 1,
  },
  {
    id: 406,
    name: 'Church Anniversary Gold',
    category: 'programme',
    value: 'linear-gradient(135deg, #271509 0%, #6B3F16 50%, #190F08 100%)',
    is_builtin: 1,
  },
  {
    id: 407,
    name: 'Special Gospel Convention',
    category: 'programme',
    value: 'linear-gradient(135deg, #091E2C 0%, #1E3A5F 50%, #3B182C 100%)',
    is_builtin: 1,
  },
];
