import { icon } from './icons.js';

export const MENU_SEGMENTS = [
  'Appetizers',
  'Main Courses',
  'Chicken Items',
  'Beef Items',
  'Quick Bites',
  'Drinks',
  'Mocktails',
  'Desserts',
  'Platters',
  'Sides & Extras',
];

export function orderMenuCategories(categories) {
  const rank = new Map(MENU_SEGMENTS.map((c, i) => [c.toLowerCase(), i]));
  return [...categories].sort((a, b) => {
    const ra = rank.has(a.toLowerCase()) ? rank.get(a.toLowerCase()) : 999;
    const rb = rank.has(b.toLowerCase()) ? rank.get(b.toLowerCase()) : 999;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
}

export function esc(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shortId(id) {
  if (!id) return '';
  return String(id).slice(-6).toUpperCase();
}

export function fmtMoney(currency, amount) {
  const n = Number(amount || 0);
  return `${currency}${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function elapsedMins(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

export function fmtDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function dishSvg(artKey = 'plate') {
  const map = {
    biryani: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="88" rx="44" ry="12" fill="#E9D5BE"/>
      <path d="M22 66C22 82 39 92 60 92C81 92 98 82 98 66H22Z" fill="#C2410C"/>
      <ellipse cx="60" cy="65" rx="38" ry="13" fill="#FDE68A"/>
      <path d="M32 62C42 46 78 46 88 62" fill="#F59E0B"/>
      <circle cx="48" cy="60" r="6" fill="#92400E"/><circle cx="71" cy="58" r="5" fill="#B45309"/>
      <ellipse cx="60" cy="54" rx="8" ry="5" fill="#FFFBEB"/>
      <circle cx="60" cy="54" r="3" fill="#F59E0B"/>
      <path d="M44 36C42 30 46 26 44 20M60 32C58 26 62 22 60 16M76 36C74 30 78 26 76 20" stroke="#EA580C" stroke-width="3" stroke-linecap="round" opacity="0.65"/>
    </svg>`,
    roast: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="72" rx="44" ry="26" fill="#FFFFFF" stroke="#E5D5C3" stroke-width="3"/>
      <ellipse cx="60" cy="72" rx="35" ry="19" fill="#FEF3C7"/>
      <path d="M36 66C36 53 50 47 64 51C76 54 83 63 80 72C77 80 62 82 48 79C39 77 36 72 36 66Z" fill="#B45309"/>
      <path d="M77 67L92 60C95 58 97 62 94 65L80 72" fill="#FDE68A" stroke="#D97706" stroke-width="2"/>
      <circle cx="48" cy="62" r="3" fill="#FDE68A"/><circle cx="58" cy="58" r="2.5" fill="#16A34A"/>
      <circle cx="67" cy="66" r="2.5" fill="#DC2626"/>
    </svg>`,
    fuchka: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="86" rx="44" ry="13" fill="#F3E5D5"/>
      <circle cx="42" cy="66" r="14" fill="#D97706"/><circle cx="42" cy="60" r="8" fill="#FDE68A"/>
      <circle cx="64" cy="58" r="14" fill="#EA580C"/><circle cx="64" cy="52" r="8" fill="#FEF3C7"/>
      <circle cx="78" cy="70" r="13" fill="#B45309"/><circle cx="78" cy="65" r="7" fill="#FDE047"/>
      <circle cx="42" cy="59" r="2.5" fill="#15803D"/><circle cx="64" cy="51" r="2.5" fill="#DC2626"/>
      <rect x="24" y="68" width="14" height="16" rx="3" fill="#7C2D12"/>
      <ellipse cx="31" cy="68" rx="7" ry="2.5" fill="#B91C1C"/>
    </svg>`,
    tehari: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="74" rx="42" ry="24" fill="#FFF" stroke="#E2D5C5" stroke-width="3"/>
      <path d="M26 70C32 48 88 48 94 70C85 84 35 84 26 70Z" fill="#FACC15"/>
      <rect x="44" y="57" width="11" height="9" rx="3" fill="#78350F"/>
      <rect x="64" y="61" width="12" height="9" rx="3" fill="#78350F"/>
      <rect x="53" y="68" width="10" height="8" rx="3" fill="#92400E"/>
      <path d="M40 60L47 54" stroke="#16A34A" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M72 56L80 51" stroke="#16A34A" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`,
    kebab: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <line x1="22" y1="88" x2="96" y2="30" stroke="#9CA3AF" stroke-width="4" stroke-linecap="round"/>
      <rect x="33" y="65" width="18" height="16" rx="4" transform="rotate(-38 33 65)" fill="#FDE047"/>
      <rect x="50" y="52" width="18" height="16" rx="4" transform="rotate(-38 50 52)" fill="#EA580C"/>
      <rect x="67" y="39" width="18" height="16" rx="4" transform="rotate(-38 67 39)" fill="#16A34A"/>
      <circle cx="88" cy="80" r="14" fill="#DCFCE7" stroke="#16A34A" stroke-width="2"/>
    </svg>`,
    drink: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M40 36H80L73 96H47L40 36Z" fill="#CCFBF1" stroke="#0F766E" stroke-width="3"/>
      <path d="M43 54H77L73 94H47L43 54Z" fill="#14B8A6" opacity="0.8"/>
      <path d="M68 20L60 66" stroke="#F97316" stroke-width="4" stroke-linecap="round"/>
      <circle cx="79" cy="36" r="10" fill="#FDE047" stroke="#CA8A04" stroke-width="2"/>
      <circle cx="53" cy="70" r="3" fill="#fff"/><circle cx="65" cy="79" r="2.5" fill="#fff"/>
    </svg>`,
    lassi: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M42 36H78L72 95H48L42 36Z" fill="#FEF3C7" stroke="#D97706" stroke-width="3"/>
      <path d="M44 48H76L72 93H48L44 48Z" fill="#F59E0B"/>
      <ellipse cx="60" cy="48" rx="16" ry="5" fill="#FDE68A"/>
      <circle cx="55" cy="46" r="2.5" fill="#16A34A"/><circle cx="64" cy="47" r="2.5" fill="#15803D"/>
      <path d="M66 20L60 58" stroke="#EA580C" stroke-width="4" stroke-linecap="round"/>
    </svg>`,
    dessert: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M34 62H86C84 82 74 90 60 90C46 90 36 82 34 62Z" fill="#F43F5E"/>
      <path d="M42 62C42 46 50 38 60 38C70 38 78 46 78 62H42Z" fill="#FDA4AF"/>
      <circle cx="60" cy="34" r="7" fill="#E11D48"/>
      <rect x="44" y="90" width="32" height="6" rx="3" fill="#BE123C"/>
      <circle cx="52" cy="53" r="3" fill="#FFF"/><circle cx="68" cy="54" r="2.5" fill="#FDE047"/>
    </svg>`,
    ramen: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M24 60H96C94 84 79 96 60 96C41 96 26 84 24 60Z" fill="#1E293B"/>
      <ellipse cx="60" cy="60" rx="36" ry="11" fill="#F97316"/>
      <path d="M38 59C48 53 72 65 82 58" stroke="#FDE047" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="48" cy="54" rx="8" ry="6" fill="#FFF"/><circle cx="48" cy="54" r="3.5" fill="#F59E0B"/>
      <line x1="68" y1="24" x2="96" y2="54" stroke="#B45309" stroke-width="4" stroke-linecap="round"/>
      <line x1="78" y1="20" x2="100" y2="48" stroke="#D97706" stroke-width="4" stroke-linecap="round"/>
    </svg>`,
    grill: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="72" rx="44" ry="24" fill="#1E293B"/>
      <rect x="34" y="54" width="46" height="26" rx="10" fill="#B91C1C"/>
      <line x1="42" y1="56" x2="48" y2="78" stroke="#450A0A" stroke-width="3"/>
      <line x1="56" y1="56" x2="62" y2="78" stroke="#450A0A" stroke-width="3"/>
      <circle cx="84" cy="64" r="8" fill="#FDE047"/>
    </svg>`,
    dumpling: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="78" rx="42" ry="18" fill="#F5EFE6" stroke="#D6C7B2" stroke-width="3"/>
      <path d="M32 70C32 56 54 56 54 70H32Z" fill="#FDE68A" stroke="#D97706" stroke-width="2"/>
      <path d="M52 62C52 48 74 48 74 62H52Z" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
      <path d="M66 72C66 58 88 58 88 72H66Z" fill="#FDE68A" stroke="#D97706" stroke-width="2"/>
      <circle cx="60" cy="76" r="3" fill="#DC2626"/>
    </svg>`,
    plate: `<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="60" cy="62" r="38" fill="#FFF" stroke="#E5D5C3" stroke-width="4"/>
      <circle cx="60" cy="62" r="26" fill="#FEF3C7"/>
      <circle cx="54" cy="58" r="9" fill="#EA580C"/>
      <circle cx="69" cy="66" r="7" fill="#16A34A"/>
    </svg>`
  };
  return map[artKey] || map.plate;
}

export function restaurantHeroImage(restaurant) {
  if (!restaurant) return '/images/food/hero_dawat.jpg';
  if (restaurant.heroImage) return restaurant.heroImage;
  if (restaurant.id === 'rest_ember' || restaurant.slug === 'spice-and-ember') {
    return '/images/food/hero_ember.jpg';
  }
  if (restaurant.id === 'rest_dawat' || restaurant.slug === 'dawat-e-bangla') {
    return '/images/food/hero_dawat.jpg';
  }
  return '/images/food/plate.jpg';
}

export function dishPhotoUrl(item) {
  if (!item) return '/images/food/plate.jpg';
  if (item.imageUrl) return item.imageUrl;
  return `/images/food/${item.artKey || 'plate'}.jpg`;
}

export function dishPhotoHtml(item, extraClass = 'dish-photo') {
  const url = dishPhotoUrl(item);
  return `
    <img
      src="${esc(url)}"
      alt="${esc(item?.name || 'Dish photo')}"
      class="${esc(extraClass)}"
      loading="lazy"
      referrerpolicy="no-referrer"
      onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='grid';"
    />
    <div class="dish-svg-fallback" style="display:none;">${dishSvg(item?.artKey)}</div>
  `;
}

export function orderStatusBadge(status) {
  const map = {
    pending_approval: ['badge-amber', 'clock', 'Awaiting Counter'],
    accepted: ['badge-blue', 'checkCircle', 'Counter Approved'],
    preparing: ['badge-accent', 'flame', 'Kitchen Preparing'],
    ready: ['badge-green', 'utensils', 'Ready to Serve'],
    completed: ['badge-neutral', 'check', 'Served'],
    rejected: ['badge-red', 'xCircle', 'Declined'],
  };
  const [cls, ico, label] = map[status] || ['badge-neutral', 'clock', status];
  return `<span class="badge ${cls}">${icon(ico, 13)} ${esc(label)}</span>`;
}

export function waiterIconAndLabel(type) {
  const map = {
    water: ['droplet', 'Drinking Water'],
    cutlery: ['utensils', 'Extra Cutlery'],
    cleaning: ['sparkles', 'Table Cleaning'],
    waiter: ['bell', 'Call Waiter'],
    napkins: ['receipt', 'Napkins & Tissue'],
    condiments: ['flame', 'Sauces & Condiments'],
    high_chair: ['chair', 'Baby High Chair'],
    takeaway: ['package', 'Takeaway Box'],
    payment_help: ['banknote', 'Bill / Cash Payment'],
    other: ['message', 'Custom Request'],
  };
  return map[type] || ['message', type];
}
