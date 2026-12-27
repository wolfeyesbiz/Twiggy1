import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  MapPin,
  ShieldCheck,
  Store,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import { SUPPORTED_CITIES, SUPPORTED_CUISINES } from '../types';
import { GenieMascot } from './GenieMascot';

export interface BrowseEntryOptions {
  city?: string;
  cuisine?: string;
  query?: string;
  openGenie?: boolean;
  openProfile?: boolean;
}

interface LandingHomeProps {
  onSignIn: (opts?: BrowseEntryOptions) => void;
  onSignUp: (opts?: BrowseEntryOptions) => void;
  onExploreIntent: (opts?: BrowseEntryOptions) => void;
}

const CITY_NEIGHBORHOODS: Record<string, string> = {
  Bengaluru: 'Indiranagar, Koramangala & HSR',
  Mumbai: 'Bandra, Lower Parel & Powai',
  Delhi: 'Connaught Place, Saket & Hauz Khas',
  Hyderabad: 'Jubilee Hills, Banjara Hills & Gachibowli',
  Pune: 'Koregaon Park, Viman Nagar & Baner',
  Chennai: 'T. Nagar, Adyar & Anna Nagar',
};

const POPULAR_DISHES = [
  'Masala Dosa',
  'Paneer Butter Masala',
  'Hyderabadi Biryani',
  'Pav Bhaji',
  'Idli Sambar',
  'Pani Puri',
  'Veg Hakka Noodles',
  'Schezwan Fried Rice',
  'Gulab Jamun',
  'Rasmalai',
  'Medu Vada',
  'Fruit Custard',
];

const SHOWCASE_CARDS = [
  {
    title: 'South Indian Tiffin',
    body: 'Crisp masala dosas, pillowy idlis, and golden medu vada served hot with sambar and coconut chutney.',
    cta: 'Order South Indian',
    cuisine: 'South Indian',
    image: '/src/assets/images/dish_idli_sambar_1798347756375.jpg',
    alt: 'Steamed idli served with sambar and chutneys',
  },
  {
    title: 'Wok & Indo-Chinese',
    body: 'Smoky hakka noodles, spicy schezwan fried rice, and sizzling starters crafted for bold cravings.',
    cta: 'Order Chinese',
    cuisine: 'Chinese',
    image: '/src/assets/images/dish_schezwan_fried_rice_1798347758838.jpg',
    alt: 'Schezwan fried rice in a dark ceramic bowl',
  },
  {
    title: 'Chaat & Street Food',
    body: 'Crisp pani puri, tangy bhel, and buttered pav bhaji straight from trusted local street kitchens.',
    cta: 'Order Street Food',
    cuisine: 'Street Food',
    image: '/src/assets/images/dish_street_food_chaat_1798345924278.jpg',
    alt: 'Indian street food chaat platter with pani puri',
  },
  {
    title: 'Desserts & Sweets',
    body: 'Saffron-soaked rasmalai, warm gulab jamun, and chilled fruit custard to finish every meal right.',
    cta: 'Order Desserts',
    cuisine: 'Desserts',
    image: '/src/assets/images/dish_rasmalai_1798347757576.jpg',
    alt: 'Creamy saffron rasmalai garnished with pistachios',
  },
];

type ExplorerTab = 'cities' | 'cuisines' | 'dishes';

function TwiggyWordmark({ light = false, size = 'md' }: { light?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const textClass =
    size === 'lg'
      ? 'text-[28px] sm:text-[32px] tracking-[0.04em]'
      : size === 'sm'
        ? 'text-[17px] tracking-[0.03em]'
        : 'text-[20px] tracking-[0.03em]';
  const markSize = size === 'lg' ? 'h-9 w-9 text-lg rounded-xl' : size === 'sm' ? 'h-6 w-6 text-xs rounded-md' : 'h-7 w-7 text-sm rounded-lg';

  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span
        className={`flex items-center justify-center font-extrabold font-display ${markSize} ${
          light ? 'bg-white text-[#eb1700]' : 'bg-[#eb1700] text-white'
        }`}
      >
        T
      </span>
      <span
        className={`font-extrabold uppercase font-display ${textClass} ${
          light ? 'text-white' : 'text-[#eb1700]'
        }`}
      >
        TWIGGY
      </span>
    </span>
  );
}

export function LandingHome({ onSignIn, onSignUp, onExploreIntent }: LandingHomeProps) {
  const [scrolled, setScrolled] = useState(false);
  const [addressQuery, setAddressQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [explorerTab, setExplorerTab] = useState<ExplorerTab>('cities');
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filteredCities = useMemo(() => {
    const q = addressQuery.trim().toLowerCase();
    if (!q) return [...SUPPORTED_CITIES];
    return SUPPORTED_CITIES.filter(
      (c) =>
        c.toLowerCase().includes(q) ||
        (CITY_NEIGHBORHOODS[c] || '').toLowerCase().includes(q),
    );
  }, [addressQuery]);

  function submitAddress() {
    const raw = addressQuery.trim();
    if (!raw) {
      onExploreIntent({ city: 'Bengaluru' });
      return;
    }
    const lower = raw.toLowerCase();
    const matchedCity = SUPPORTED_CITIES.find(
      (c) =>
        lower.includes(c.toLowerCase()) ||
        (CITY_NEIGHBORHOODS[c] || '').toLowerCase().includes(lower),
    );
    if (matchedCity) {
      onExploreIntent({ city: matchedCity });
    } else {
      onExploreIntent({ city: 'All', query: raw });
    }
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-white text-[#191919]">
      {/* Sticky Prism Header */}
      <header
        className={`fixed inset-x-0 top-0 z-40 h-16 transition-all duration-200 ${
          scrolled
            ? 'border-b border-[#e4e4e4] bg-white shadow-sm'
            : 'bg-transparent'
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className={`transition-opacity duration-200 ${
              scrolled ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:pointer-events-none'
            }`}
            aria-label="Twiggy home"
          >
            <TwiggyWordmark light={!scrolled} size="sm" />
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSignIn()}
              className="h-10 rounded-full bg-[#eb1700] px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#d91400] whitespace-nowrap"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onSignUp()}
              className={`h-10 rounded-full px-4 text-sm font-bold transition-colors whitespace-nowrap ${
                scrolled
                  ? 'bg-[#f7f7f7] text-[#191919] hover:bg-[#efefef]'
                  : 'bg-white text-[#191919] shadow-sm hover:bg-[#f7f7f7]'
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>
      </header>

      {/* Full-bleed Hero Banner */}
      <section className="relative flex min-h-[600px] sm:min-h-[650px] w-full flex-col items-center justify-center overflow-hidden bg-[#191919] px-4 pt-20 pb-14">
        {/* Curated local photo mosaic backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-2 sm:grid-cols-3 sm:grid-rows-2"
        >
          <img
            src="/src/assets/images/dish_biryani_feast_1798345924561.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <img
            src="/src/assets/images/dish_south_indian_dosa_1798345924349.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <img
            src="/src/assets/images/dish_north_indian_paneer_1798345923939.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="hidden h-full w-full object-cover sm:block"
          />
          <img
            src="/src/assets/images/dish_street_food_chaat_1798345924278.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <img
            src="/src/assets/images/dish_chinese_noodles_1798345924703.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <img
            src="/src/assets/images/dish_desserts_indian_1798345926224.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="hidden h-full w-full object-cover sm:block"
          />
        </div>

        {/* High-contrast dark scrim matching Prism hero */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-black/60 to-black/75"
        />

        <div className="relative z-10 flex w-full max-w-[680px] flex-col items-center text-center">
          <div className="mb-5 hidden sm:block">
            <TwiggyWordmark light size="lg" />
          </div>

          <h1 className="font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.02em] text-white uppercase sm:text-[48px]">
            ₹0 delivery fee on first order
          </h1>
          <p className="mt-2.5 text-sm font-medium text-white/90 sm:text-base">
            Other fees apply · Free delivery on orders above ₹499
          </p>

          {/* Floating Address / City Search Bar */}
          <div ref={searchWrapRef} className="relative mt-7 w-full max-w-[440px]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitAddress();
              }}
              className="flex h-14 items-center rounded-full bg-white pl-4 pr-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.28)] ring-1 ring-black/5 focus-within:ring-2 focus-within:ring-[#eb1700]"
            >
              <MapPin className="h-5 w-5 shrink-0 text-[#606060]" />
              <input
                type="text"
                value={addressQuery}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setAddressQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder="Enter delivery city or dish"
                aria-label="Enter delivery city or dish"
                className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] font-medium text-[#191919] outline-none placeholder:text-[#767676]"
              />
              <button
                type="submit"
                aria-label="Find restaurants"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eb1700] text-white transition-colors hover:bg-[#d91400]"
              >
                <ArrowRight className="h-5 w-5" />
              </button>
            </form>

            {dropdownOpen && (
              <div className="absolute left-0 right-0 top-[62px] z-30 overflow-hidden rounded-2xl border border-[#e4e4e4] bg-white py-2 text-left shadow-xl">
                <p className="px-4 py-1 text-[11px] font-semibold text-[#767676]">
                  Available cities
                </p>
                {filteredCities.length > 0 ? (
                  filteredCities.map((city) => (
                    <button
                      key={city}
                      type="button"
                      onClick={() => {
                        setAddressQuery(city);
                        setDropdownOpen(false);
                        onExploreIntent({ city });
                      }}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#f7f7f7]"
                    >
                      <MapPin className="h-4 w-4 shrink-0 text-[#eb1700]" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#191919]">{city}</p>
                        <p className="truncate text-xs text-[#606060]">
                          {CITY_NEIGHBORHOODS[city]}
                        </p>
                      </div>
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      submitAddress();
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#f7f7f7]"
                  >
                    <UtensilsCrossed className="h-4 w-4 shrink-0 text-[#eb1700]" />
                    <span className="text-sm font-semibold text-[#191919]">
                      Search dishes for &ldquo;{addressQuery.trim()}&rdquo;
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Secondary Elevated Pill Actions */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onSignIn()}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#191919] shadow-md transition-colors hover:bg-[#f7f7f7]"
            >
              <User className="h-4 w-4" />
              Sign in for saved address
            </button>
            <button
              type="button"
              onClick={() => onSignUp()}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#191919] shadow-md transition-colors hover:bg-[#f7f7f7]"
            >
              <span>Create free account</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 3-Column Value Prop Row */}
      <section className="mx-auto max-w-[1184px] px-5 py-16 sm:py-24">
        <div className="grid gap-12 md:grid-cols-3 md:gap-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#fef1ee]">
              <GenieMascot size={74} expression="wave" />
            </div>
            <h2 className="mt-6 text-[28px] font-bold leading-tight tracking-[-0.02em] text-[#191919]">
              Meet Zuzu, your Genie
            </h2>
            <p className="mt-3 max-w-[280px] text-[16px] leading-relaxed text-[#606060]">
              Ask in plain English for spicy veg meals, Jain picks, or dinner under ₹300 and get verified matches fast.
            </p>
            <button
              type="button"
              onClick={() => onExploreIntent({ openGenie: true })}
              className="mt-4 inline-flex items-center gap-1 text-[16px] font-bold text-[#eb1700] transition-colors hover:text-[#b71000]"
            >
              Ask Genie
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#fef1ee] text-[#eb1700]">
              <Store className="h-11 w-11" strokeWidth={1.75} />
            </div>
            <h2 className="mt-6 text-[28px] font-bold leading-tight tracking-[-0.02em] text-[#191919]">
              120 Local Kitchens
            </h2>
            <p className="mt-3 max-w-[280px] text-[16px] leading-relaxed text-[#606060]">
              Explore 3,000 dishes across 6 Indian cities—from crispy morning tiffin to late-night biryani feasts.
            </p>
            <button
              type="button"
              onClick={() => onExploreIntent({ city: 'All' })}
              className="mt-4 inline-flex items-center gap-1 text-[16px] font-bold text-[#eb1700] transition-colors hover:text-[#b71000]"
            >
              Browse menus
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#fef1ee] text-[#eb1700]">
              <Clock className="h-11 w-11" strokeWidth={1.75} />
            </div>
            <h2 className="mt-6 text-[28px] font-bold leading-tight tracking-[-0.02em] text-[#191919]">
              Live Order Tracking
            </h2>
            <p className="mt-3 max-w-[280px] text-[16px] leading-relaxed text-[#606060]">
              Every order moves in real time from placed to preparing and out for delivery with clear ETAs.
            </p>
            <button
              type="button"
              onClick={() => onSignUp()}
              className="mt-4 inline-flex items-center gap-1 text-[16px] font-bold text-[#eb1700] transition-colors hover:text-[#b71000]"
            >
              Get started
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Editorial Feature 1 — White Overlap Section */}
      <section className="mx-auto max-w-[1184px] px-5 pt-4 pb-16 sm:pb-20">
        <div className="grid items-center gap-10 md:grid-cols-12 md:gap-14">
          <div className="order-2 md:order-1 md:col-span-5">
            <h2 className="text-[32px] font-extrabold leading-[1.1] tracking-[-0.02em] text-[#191919] sm:text-[40px]">
              Everything you crave, delivered.
            </h2>
            <p className="mt-3 text-lg font-bold text-[#191919]">
              Your favorite local kitchens, all in one place
            </p>
            <p className="mt-3 text-[16px] leading-relaxed text-[#606060]">
              From fragrant Hyderabadi biryani and flaky masala dosas to comforting North Indian curries, discover dishes rated by real diners across your city.
            </p>
            <button
              type="button"
              onClick={() => onExploreIntent({ city: 'Hyderabad', cuisine: 'Biryani' })}
              className="mt-6 inline-flex h-11 items-center rounded-full bg-[#eb1700] px-6 text-sm font-bold text-white transition-colors hover:bg-[#d91400]"
            >
              Find restaurants
            </button>
          </div>
          <div className="order-1 md:order-2 md:col-span-7">
            <div className="relative z-10 overflow-hidden rounded-2xl shadow-lg md:-mb-20">
              <img
                src="/src/assets/images/dish_biryani_feast_1798345924561.jpg"
                alt="Hyderabadi biryani feast served in a traditional pot"
                referrerPolicy="no-referrer"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Feature 2 — Blush Band */}
      <section className="bg-[#fef1ee] py-16 md:pt-32 md:pb-20">
        <div className="mx-auto grid max-w-[1184px] items-center gap-10 px-5 md:grid-cols-12 md:gap-14">
          <div className="md:col-span-7">
            <div className="overflow-hidden rounded-2xl shadow-md">
              <img
                src="/src/assets/images/dish_north_indian_paneer_1798345923939.jpg"
                alt="Creamy paneer butter masala with garlic naan"
                referrerPolicy="no-referrer"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
          <div className="md:col-span-5">
            <div className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-[#eb1700]">
              <ShieldCheck className="h-4 w-4" />
              Safety-first ordering
            </div>
            <h2 className="text-[32px] font-extrabold leading-[1.1] tracking-[-0.02em] text-[#191919] sm:text-[40px]">
              Zero surprises on every bite
            </h2>
            <p className="mt-3 text-[16px] leading-relaxed text-[#606060]">
              Set your vegetarian, Jain, eggetarian, or non-veg rules and exclude peanuts, dairy, gluten, or shellfish once. Twiggy filters every menu and blocks unsafe cart items automatically.
            </p>
            <button
              type="button"
              onClick={() => onExploreIntent({ openProfile: true })}
              className="mt-6 inline-flex h-11 items-center rounded-full bg-[#eb1700] px-6 text-sm font-bold text-white transition-colors hover:bg-[#d91400]"
            >
              Set preferences
            </button>
          </div>
        </div>
      </section>

      {/* Dark Splash Banner */}
      <section className="relative flex h-[440px] sm:h-[480px] w-full items-center justify-center overflow-hidden bg-[#191919] px-5 text-center">
        <img
          src="/src/assets/images/dish_pav_bhaji_1798347758847.jpg"
          alt="Buttered pav bhaji garnished with cilantro and lime"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-black/58"
        />
        <div className="relative z-10 max-w-[560px]">
          <h2 className="text-[32px] font-extrabold leading-[1.1] tracking-[-0.02em] text-white sm:text-[42px]">
            Street food, tiffin, and midnight feasts
          </h2>
          <p className="mt-3 text-base font-medium text-white/90 sm:text-lg">
            One search across 120 open kitchens with real prep times, honest pricing, and allergen checks before checkout.
          </p>
          <button
            type="button"
            onClick={() => onExploreIntent({ city: 'Mumbai', cuisine: 'Street Food' })}
            className="mt-7 inline-flex h-11 items-center rounded-full bg-[#eb1700] px-7 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#d91400]"
          >
            Explore now
          </button>
        </div>
      </section>

      {/* 2x2 Cuisine Showcase Grid — Blush Band */}
      <section className="bg-[#fef1ee] py-16 sm:py-20">
        <div className="mx-auto max-w-[1184px] px-5">
          <div className="mx-auto mb-12 max-w-[520px] text-center">
            <h2 className="text-[30px] font-extrabold leading-tight tracking-[-0.02em] text-[#191919] sm:text-[36px]">
              Explore popular cravings across India
            </h2>
          </div>

          <div className="grid gap-10 md:grid-cols-2 md:gap-8">
            {SHOWCASE_CARDS.map((card) => (
              <div key={card.title} className="flex flex-col items-center text-center">
                <div className="w-full overflow-hidden rounded-2xl shadow-sm">
                  <img
                    src={card.image}
                    alt={card.alt}
                    referrerPolicy="no-referrer"
                    className="aspect-[16/10] w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                  />
                </div>
                <h3 className="mt-6 text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-[#191919] sm:text-[32px]">
                  {card.title}
                </h3>
                <p className="mt-2.5 max-w-[440px] text-[15px] leading-relaxed text-[#606060]">
                  {card.body}
                </p>
                <button
                  type="button"
                  onClick={() => onExploreIntent({ cuisine: card.cuisine, city: 'All' })}
                  className="mt-5 inline-flex h-10 items-center rounded-full bg-[#eb1700] px-5 text-sm font-bold text-white transition-colors hover:bg-[#d91400]"
                >
                  {card.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Neighborhood Explorer Tabs */}
      <section className="mx-auto max-w-[1130px] px-5 py-16 sm:py-20">
        <h2 className="text-center text-[28px] font-extrabold tracking-[-0.02em] text-[#191919] sm:text-[32px]">
          Get more from your neighborhood
        </h2>

        <div className="mt-8 grid grid-cols-3 border-b border-[#e4e4e4]">
          {(
            [
              { id: 'cities', label: 'Top Cities' },
              { id: 'cuisines', label: 'Top Cuisines' },
              { id: 'dishes', label: 'Popular Dishes' },
            ] as const
          ).map((t) => {
            const active = explorerTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setExplorerTab(t.id)}
                className={`border-b-2 pb-3 text-sm font-bold transition-colors sm:text-base ${
                  active
                    ? 'border-[#191919] text-[#191919]'
                    : 'border-transparent text-[#606060] hover:text-[#191919]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 md:grid-cols-4">
          {explorerTab === 'cities' &&
            SUPPORTED_CITIES.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => onExploreIntent({ city })}
                className="py-1.5 text-left text-[15px] font-medium text-[#191919] transition-colors hover:text-[#eb1700]"
              >
                {city}
              </button>
            ))}

          {explorerTab === 'cuisines' &&
            SUPPORTED_CUISINES.map((cuisine) => (
              <button
                key={cuisine}
                type="button"
                onClick={() => onExploreIntent({ city: 'All', cuisine })}
                className="py-1.5 text-left text-[15px] font-medium text-[#191919] transition-colors hover:text-[#eb1700]"
              >
                {cuisine}
              </button>
            ))}

          {explorerTab === 'dishes' &&
            POPULAR_DISHES.map((dish) => (
              <button
                key={dish}
                type="button"
                onClick={() => onExploreIntent({ city: 'All', query: dish })}
                className="py-1.5 text-left text-[15px] font-medium text-[#191919] transition-colors hover:text-[#eb1700]"
              >
                {dish}
              </button>
            ))}
        </div>
      </section>

      {/* Dark Inverse Footer */}
      <footer className="bg-[#191919] text-white">
        <div className="mx-auto max-w-[1160px] px-5 pt-14 pb-10">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <h3 className="text-sm font-bold text-white">Popular Cuisines</h3>
              <ul className="mt-3 space-y-2 text-[13px] text-[#c4c4c4]">
                {SUPPORTED_CUISINES.slice(0, 6).map((c) => (
                  <li key={c}>
                    <button
                      type="button"
                      onClick={() => onExploreIntent({ city: 'All', cuisine: c })}
                      className="transition-colors hover:text-white"
                    >
                      {c}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">Explore Cities</h3>
              <ul className="mt-3 space-y-2 text-[13px] text-[#c4c4c4]">
                {SUPPORTED_CITIES.map((city) => (
                  <li key={city}>
                    <button
                      type="button"
                      onClick={() => onExploreIntent({ city })}
                      className="transition-colors hover:text-white"
                    >
                      {city}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">For Diners</h3>
              <ul className="mt-3 space-y-2 text-[13px] text-[#c4c4c4]">
                <li>
                  <button
                    type="button"
                    onClick={() => onExploreIntent({ openGenie: true })}
                    className="transition-colors hover:text-white"
                  >
                    Ask Zuzu Genie
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onExploreIntent({ openProfile: true })}
                    className="transition-colors hover:text-white"
                  >
                    Diet &amp; Allergen Guardrails
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onExploreIntent({ city: 'All' })}
                    className="transition-colors hover:text-white"
                  >
                    Browse All Kitchens
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">Account</h3>
              <ul className="mt-3 space-y-2 text-[13px] text-[#c4c4c4]">
                <li>
                  <button
                    type="button"
                    onClick={() => onSignIn()}
                    className="transition-colors hover:text-white"
                  >
                    Sign In
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onSignUp()}
                    className="transition-colors hover:text-white"
                  >
                    Create Account
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/15 pt-6 sm:flex-row sm:items-center">
            <TwiggyWordmark light size="sm" />
            <p className="text-xs text-[#a3a3a3]">© 2026 Twiggy. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
