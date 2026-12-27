import type { DishCardData } from '../types';

interface DishTheme {
  bg: string;
  accent: string;
  ink: string;
  label: string;
  motif:
    | 'brownie'
    | 'chikki'
    | 'salad'
    | 'bowl'
    | 'khichdi'
    | 'sprouts'
    | 'fish'
    | 'crab'
    | 'prawn'
    | 'thali'
    | 'paratha'
    | 'chole'
    | 'dal'
    | 'rice'
    | 'curry'
    | 'rogan'
    | 'roll'
    | 'vadapav'
    | 'dabeli'
    | 'manchurian'
    | 'kungpao'
    | 'upma'
    | 'lemonrice'
    | 'chettinad'
    | 'generic';
}

function getBaseDishName(name: string): string {
  return name.replace(/\s*\((Regular|Large|Combo|Special)\)$/i, '').trim();
}

function getDishTheme(dish: DishCardData): DishTheme {
  const base = getBaseDishName(dish.name).toLowerCase();

  if (base.includes('brownie')) {
    return { bg: '#f4ebe4', accent: '#5a3220', ink: '#3b1f14', label: 'Baked Dessert', motif: 'brownie' };
  }
  if (base.includes('chikki')) {
    return { bg: '#fbf0dc', accent: '#b36b1c', ink: '#6b3b09', label: 'Jaggery Sweet', motif: 'chikki' };
  }
  if (base.includes('quinoa')) {
    return { bg: '#eef5ea', accent: '#3d7a37', ink: '#224a1e', label: 'Grain Salad', motif: 'salad' };
  }
  if (base.includes('paneer tikka salad')) {
    return { bg: '#f2f5e6', accent: '#a84f1f', ink: '#5e2c11', label: 'Protein Salad', motif: 'salad' };
  }
  if (base.includes('sprouts')) {
    return { bg: '#ebf6ee', accent: '#2f7f47', ink: '#1b4f2b', label: 'Fresh Chaat', motif: 'sprouts' };
  }
  if (base.includes('grilled chicken')) {
    return { bg: '#f5efe6', accent: '#9e5324', ink: '#592d11', label: 'Power Bowl', motif: 'bowl' };
  }
  if (base.includes('khichdi')) {
    return { bg: '#fbf6e3', accent: '#a67b14', ink: '#5c4308', label: 'Comfort Bowl', motif: 'khichdi' };
  }
  if (base.includes('fish fry')) {
    return { bg: '#f9eee8', accent: '#b54624', ink: '#6b2510', label: 'Coastal Crispy', motif: 'fish' };
  }
  if (base.includes('crab')) {
    return { bg: '#fcece8', accent: '#bd2f1c', ink: '#70180d', label: 'Coastal Spice', motif: 'crab' };
  }
  if (base.includes('prawn')) {
    return { bg: '#fdf0e6', accent: '#c74f1e', ink: '#752b0e', label: 'Coastal Curry', motif: 'prawn' };
  }
  if (base.includes('thali')) {
    return { bg: '#f4f0e8', accent: '#4b6b43', ink: '#2b4026', label: 'Coastal Platter', motif: 'thali' };
  }
  if (base.includes('paratha')) {
    return { bg: '#f9f1e1', accent: '#a8671c', ink: '#61380c', label: 'Stuffed Flatbread', motif: 'paratha' };
  }
  if (base.includes('chole')) {
    return { bg: '#f8ece2', accent: '#a34818', ink: '#5e270b', label: 'Punjabi Classic', motif: 'chole' };
  }
  if (base.includes('dal makhani')) {
    return { bg: '#f2e8e2', accent: '#6e3422', ink: '#421d12', label: 'Slow-Simmered', motif: 'dal' };
  }
  if (base.includes('jeera rice')) {
    return { bg: '#f5f4ee', accent: '#766b46', ink: '#423b24', label: 'Basmati Side', motif: 'rice' };
  }
  if (base.includes('butter chicken')) {
    return { bg: '#fceee5', accent: '#c4461d', ink: '#70240d', label: 'Creamy Curry', motif: 'curry' };
  }
  if (base.includes('rogan josh')) {
    return { bg: '#f7e6e4', accent: '#9b221a', ink: '#59100b', label: 'Kashmiri Curry', motif: 'rogan' };
  }
  if (base.includes('kathi roll')) {
    return { bg: '#f7efe3', accent: '#945224', ink: '#542c11', label: 'Street Wrap', motif: 'roll' };
  }
  if (base.includes('vada pav')) {
    return { bg: '#faf0dc', accent: '#b86214', ink: '#663408', label: 'Mumbai Classic', motif: 'vadapav' };
  }
  if (base.includes('dabeli')) {
    return { bg: '#fbeee0', accent: '#bd4e1b', ink: '#6b290d', label: 'Kutchi Street', motif: 'dabeli' };
  }
  if (base.includes('manchurian')) {
    return { bg: '#f5ebe4', accent: '#8f3518', ink: '#521c0b', label: 'Indo-Chinese', motif: 'manchurian' };
  }
  if (base.includes('kung pao')) {
    return { bg: '#f9eae5', accent: '#a82c1c', ink: '#5e160d', label: 'Wok Tossed', motif: 'kungpao' };
  }
  if (base.includes('upma')) {
    return { bg: '#f7f3e8', accent: '#8c7238', ink: '#4f3f1d', label: 'Tiffin Classic', motif: 'upma' };
  }
  if (base.includes('lemon rice')) {
    return { bg: '#fcf6dc', accent: '#b0890d', ink: '#634b04', label: 'Tangy Rice', motif: 'lemonrice' };
  }
  if (base.includes('chettinad')) {
    return { bg: '#f7e7e1', accent: '#9c2d17', ink: '#571609', label: 'Spiced Roast', motif: 'chettinad' };
  }
  return { bg: '#f4f4f2', accent: '#5c5c58', ink: '#292927', label: dish.restaurant_cuisine, motif: 'generic' };
}

function DishMotifSvg({ motif, accent }: { motif: DishTheme['motif']; accent: string }) {
  switch (motif) {
    case 'brownie':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <rect x="14" y="24" width="52" height="22" rx="4" fill={accent} />
          <path d="M14 28L30 14H66L50 28H14Z" fill={accent} opacity="0.72" />
          <path d="M22 30C28 28 36 33 44 29C51 26 57 30 62 28" stroke="#fff" strokeOpacity="0.45" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="34" cy="20" r="2.2" fill="#fff" fillOpacity="0.6" />
          <circle cx="48" cy="19" r="1.8" fill="#fff" fillOpacity="0.5" />
        </svg>
      );
    case 'chikki':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <rect x="16" y="14" width="48" height="32" rx="5" fill={accent} opacity="0.88" />
          <path d="M32 14V46M48 14V46M16 30H64" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.8" />
          <circle cx="24" cy="22" r="2.4" fill="#fff" fillOpacity="0.55" />
          <circle cx="40" cy="22" r="2.2" fill="#fff" fillOpacity="0.55" />
          <circle cx="56" cy="38" r="2.4" fill="#fff" fillOpacity="0.55" />
          <circle cx="25" cy="38" r="2" fill="#fff" fillOpacity="0.55" />
          <circle cx="41" cy="39" r="2.2" fill="#fff" fillOpacity="0.55" />
        </svg>
      );
    case 'salad':
    case 'sprouts':
    case 'bowl':
    case 'khichdi':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <path d="M12 28H68C68 42.36 55.46 52 40 52C24.54 52 12 42.36 12 28Z" fill={accent} />
          <circle cx="27" cy="23" r="6" fill={accent} opacity="0.5" />
          <circle cx="40" cy="19" r="7" fill={accent} opacity="0.72" />
          <circle cx="53" cy="23" r="6" fill={accent} opacity="0.45" />
          <path d="M16 28H64" stroke="#fff" strokeOpacity="0.6" strokeWidth="2" />
        </svg>
      );
    case 'fish':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <path d="M16 30C24 16 44 14 58 26L68 18V42L58 34C44 46 24 44 16 30Z" fill={accent} />
          <circle cx="29" cy="27" r="2.2" fill="#fff" />
          <path d="M38 22C42 26 42 34 38 38M46 23C49 27 49 33 46 37" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'crab':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <ellipse cx="40" cy="34" rx="18" ry="12" fill={accent} />
          <path d="M22 28C14 24 13 15 21 15C25 15 26 20 23 23" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M58 28C66 24 67 15 59 15C55 15 54 20 57 23" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M22 39L14 45M58 39L66 45M26 43L20 50M54 43L60 50" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'prawn':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <path d="M52 17C34 12 20 22 22 35C24 45 36 49 46 43C51 40 50 33 44 33C39 33 36 37 33 35C30 32 33 24 43 24C49 24 56 26 60 22L52 17Z" fill={accent} />
          <path d="M46 43L55 48L51 39" fill={accent} opacity="0.7" />
        </svg>
      );
    case 'thali':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <circle cx="40" cy="30" r="24" stroke={accent} strokeWidth="2.8" fill="#fff" fillOpacity="0.45" />
          <circle cx="31" cy="22" r="5.5" fill={accent} opacity="0.85" />
          <circle cx="49" cy="22" r="5.5" fill={accent} opacity="0.6" />
          <circle cx="40" cy="38" r="8" fill={accent} opacity="0.35" />
          <circle cx="26" cy="37" r="4" fill={accent} opacity="0.5" />
        </svg>
      );
    case 'paratha':
    case 'chole':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <circle cx="40" cy="30" r="21" fill={accent} opacity="0.25" stroke={accent} strokeWidth="2.4" />
          <path d="M26 24C34 18 48 18 54 25C57 32 50 43 38 44C28 45 20 35 26 24Z" fill={accent} opacity="0.85" />
          <circle cx="35" cy="29" r="2.2" fill="#fff" fillOpacity="0.55" />
          <circle cx="46" cy="33" r="1.9" fill="#fff" fillOpacity="0.5" />
          <circle cx="39" cy="38" r="1.6" fill="#fff" fillOpacity="0.45" />
        </svg>
      );
    case 'dal':
    case 'curry':
    case 'rogan':
    case 'chettinad':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <path d="M14 26H66C66 41 54.4 51 40 51C25.6 51 14 41 14 26Z" fill={accent} />
          <path d="M30 19C28 15 32 13 30 9M40 18C38 14 42 12 40 8M50 19C48 15 52 13 50 9" stroke={accent} strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
          <path d="M24 31C31 35 47 35 55 31" stroke="#fff" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'roll':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <rect x="14" y="21" width="52" height="19" rx="9.5" transform="rotate(-10 40 30)" fill={accent} />
          <ellipse cx="22" cy="33" rx="6" ry="8" transform="rotate(-10 22 33)" fill="#fff" fillOpacity="0.45" />
          <path d="M30 22L36 39M42 20L48 37" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.8" />
        </svg>
      );
    case 'vadapav':
    case 'dabeli':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <path d="M16 28C16 17 27 12 40 12C53 12 64 17 64 28H16Z" fill={accent} />
          <rect x="14" y="30" width="52" height="7" rx="3.5" fill={accent} opacity="0.58" />
          <rect x="16" y="39" width="48" height="9" rx="4.5" fill={accent} opacity="0.88" />
        </svg>
      );
    case 'manchurian':
    case 'kungpao':
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <circle cx="30" cy="24" r="9" fill={accent} />
          <circle cx="49" cy="25" r="9" fill={accent} opacity="0.82" />
          <circle cx="39" cy="38" r="9.5" fill={accent} opacity="0.92" />
          <circle cx="26" cy="21" r="2" fill="#fff" fillOpacity="0.45" />
          <circle cx="47" cy="22" r="2" fill="#fff" fillOpacity="0.45" />
          <circle cx="37" cy="35" r="2" fill="#fff" fillOpacity="0.45" />
        </svg>
      );
    case 'rice':
    case 'upma':
    case 'lemonrice':
    default:
      return (
        <svg viewBox="0 0 80 60" className="h-14 w-16" fill="none" aria-hidden="true">
          <path d="M14 31H66C66 44 54.4 52 40 52C25.6 52 14 44 14 31Z" fill={accent} />
          <path d="M18 31C22 18 32 13 40 13C48 13 58 18 62 31H18Z" fill={accent} opacity="0.4" />
          <circle cx="33" cy="23" r="1.8" fill={accent} />
          <circle cx="44" cy="21" r="1.8" fill={accent} />
          <circle cx="39" cy="26" r="1.6" fill={accent} />
        </svg>
      );
  }
}

export function DishVisual({
  dish,
  compact = false,
}: {
  dish: DishCardData;
  compact?: boolean;
}) {
  const theme = getDishTheme(dish);
  const baseName = getBaseDishName(dish.name);

  if (compact) {
    return (
      <div
        className="flex h-full w-full items-center justify-center"
        style={{ backgroundColor: theme.bg }}
      >
        <div className="scale-75">
          <DishMotifSvg motif={theme.motif} accent={theme.accent} />
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center px-5 py-4 text-center"
      style={{ backgroundColor: theme.bg }}
    >
      <DishMotifSvg motif={theme.motif} accent={theme.accent} />
      <p
        className="mt-2 line-clamp-1 text-[15px] font-bold tracking-tight"
        style={{ color: theme.ink }}
      >
        {baseName}
      </p>
      <p
        className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
        style={{ color: theme.accent }}
      >
        {theme.label}
      </p>
    </div>
  );
}
