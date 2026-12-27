import { useEffect, useState } from 'react';
import { Clock, Search, Star, X } from 'lucide-react';
import {
  KNOWN_ALLERGENS,
  SUPPORTED_CITIES,
  SUPPORTED_CUISINES,
  type Diet,
  type DishCardData,
  type RestaurantSearchItem,
} from '../types';
import { api, formatRupees } from '../lib/api';
import { DishCard } from './DishCard';
import { DishVisual } from './DishVisual';

interface BrowseViewProps {
  defaultCity: string;
  defaultDiet: Diet;
  defaultAllergens: string[];
  onAddDish: (dish: DishCardData) => void;
  addingDishId: string | null;
}

export function BrowseView({
  defaultCity,
  defaultDiet,
  defaultAllergens,
  onAddDish,
  addingDishId,
}: BrowseViewProps) {
  const [city, setCity] = useState<string>(defaultCity || 'Bengaluru');
  const [cuisine, setCuisine] = useState<string>('All');
  const [diet, setDiet] = useState<string>(defaultDiet || 'nonveg');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [excluded, setExcluded] = useState<string[]>(defaultAllergens);
  const [includeClosed, setIncludeClosed] = useState(false);

  const [results, setResults] = useState<RestaurantSearchItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRestId, setSelectedRestId] = useState<string | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuData, setMenuData] = useState<{
    restaurant: RestaurantSearchItem['restaurant'];
    dishes: DishCardData[];
  } | null>(null);

  useEffect(() => {
    setCity(defaultCity);
  }, [defaultCity]);

  useEffect(() => {
    setDiet(defaultDiet);
  }, [defaultDiet]);

  useEffect(() => {
    setExcluded(defaultAllergens);
  }, [defaultAllergens]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.searchRestaurants({
          city: city === 'All' ? undefined : city,
          cuisine: cuisine === 'All' ? undefined : cuisine,
          diet,
          max_price: maxPrice ? Number(maxPrice) : undefined,
          q: query.trim() || undefined,
          exclude_allergens: excluded.length ? excluded.join(',') : undefined,
          include_closed: includeClosed,
          limit: 30,
        });
        if (!active) return;
        setResults(res.data.results);
        setTotalMatched(res.data.total_restaurants_matched);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load restaurants.');
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [city, cuisine, diet, maxPrice, query, excluded, includeClosed]);

  async function openMenu(restaurantId: string) {
    setSelectedRestId(restaurantId);
    setMenuLoading(true);
    try {
      const res = await api.getMenu(restaurantId);
      const r = res.data.restaurant;
      setMenuData({
        restaurant: r,
        dishes: res.data.dishes.map((d) => ({
          id: d.id,
          restaurant_id: r.id,
          restaurant_name: r.name,
          restaurant_cuisine: r.cuisine,
          restaurant_rating: r.rating,
          restaurant_city: r.city,
          restaurant_is_open: r.is_open,
          name: d.name,
          price: d.price,
          rating: d.rating,
          spice_level: d.spice_level,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          allergens: d.allergens,
          prep_minutes: d.prep_minutes,
          eta_minutes: d.eta_minutes,
          image_url: d.image_url,
        })),
      });
    } catch {
      setMenuData(null);
    } finally {
      setMenuLoading(false);
    }
  }

  function toggleAllergen(id: string) {
    setExcluded((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      <div className="flex gap-4 overflow-x-auto px-6 py-3">
        {[['All','🍽️'],['South Indian','🥞'],['North Indian','🍛'],['Biryani','🍚'],['Chinese','🥡'],['Desserts','🍨'],['Street Food','🌮'],['Healthy','🥗'],['Seafood','🦐']].map(([name, icon]) => (
          <button key={name} type="button" onClick={() => setCuisine(name)} className={`flex shrink-0 flex-col items-center gap-1 text-xs font-semibold transition-transform hover:scale-110 ${cuisine === name ? 'text-[#eb1700]' : ''}`}>
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#f7f7f7] text-2xl">{icon}</span>{name}
          </button>
        ))}
      </div>
      <div className="shrink-0 border-b border-[#e4e4e4] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#191919]">Browse Restaurants</h1>
            <p className="mt-0.5 text-xs text-[#606060] tabular-nums">
              {totalMatched} matching open kitchen{totalMatched === 1 ? '' : 's'} across our 120-restaurant, 3,000-dish dataset
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[#606060]">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
              className="accent-[#eb1700]"
            />
            Show closed
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767676]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes, paneer, dosa, biryani..."
              className="h-9 w-full rounded-full border border-[#e4e4e4] bg-[#f7f7f7] pl-9 pr-3 text-sm text-[#191919] outline-none transition-colors focus:border-[#191919] focus:bg-white"
            />
          </div>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-9 rounded-full border border-[#e4e4e4] bg-[#f7f7f7] px-3 text-xs font-semibold text-[#191919] outline-none focus:border-[#191919]"
          >
            <option value="All">All cities</option>
            {SUPPORTED_CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="h-9 rounded-full border border-[#e4e4e4] bg-[#f7f7f7] px-3 text-xs font-semibold text-[#191919] outline-none focus:border-[#191919]"
          >
            <option value="All">All cuisines</option>
            {SUPPORTED_CUISINES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            className="h-9 rounded-full border border-[#e4e4e4] bg-[#f7f7f7] px-3 text-xs font-semibold text-[#191919] outline-none focus:border-[#191919]"
          >
            <option value="nonveg">All diets</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="veg">Vegetarian</option>
            <option value="jain">Jain-friendly</option>
          </select>

          <select
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="h-9 rounded-full border border-[#e4e4e4] bg-[#f7f7f7] px-3 text-xs font-semibold text-[#191919] outline-none focus:border-[#191919]"
          >
            <option value="">Any price</option>
            <option value="150">Under ₹150</option>
            <option value="250">Under ₹250</option>
            <option value="350">Under ₹350</option>
            <option value="500">Under ₹500</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium text-[#767676]">Exclude allergens:</span>
          {KNOWN_ALLERGENS.map((a) => {
            const active = excluded.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleAllergen(a.id)}
                className={`h-7 rounded-full border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#191919] bg-[#191919] text-white'
                    : 'border-[#e4e4e4] bg-white text-[#606060] hover:border-[#191919] hover:text-[#191919]'
                }`}
              >
                No {a.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        {error && (
          <div className="mb-4 rounded-lg border border-[#fec7bd] bg-[#fff0ed] p-3 text-sm text-[#b71000]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-xl bg-[#f7f7f7]" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-base font-bold text-[#191919]">No matching dishes found</p>
            <p className="mt-1 text-sm text-[#606060]">
              Try widening your price range, switching city, or clearing a cuisine filter.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {results.map((item) => (
              <section key={item.restaurant.id} className="border-b border-[#efefef] pb-7 last:border-b-0">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#606060]">
                      <span>{item.restaurant.cuisine}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.restaurant.city}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 font-semibold text-[#191919] tabular-nums">
                        <Star className="h-3 w-3 fill-[#191919]" />
                        {item.restaurant.rating.toFixed(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 tabular-nums">
                        <Clock className="h-3 w-3" />
                        ~{item.restaurant.eta_minutes}m
                      </span>
                      {!item.restaurant.is_open && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#b71000]">Closed</span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-0.5 text-lg font-bold text-[#191919]">
                      {item.restaurant.name}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => openMenu(item.restaurant.id)}
                    className="text-xs font-semibold text-[#eb1700] transition-colors hover:text-[#b71000] whitespace-nowrap shrink-0"
                  >
                    View full menu →
                  </button>
                </div>

                <div className="mt-3.5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {(() => {
                    const seenBase = new Set<string>();
                    const uniqueFirst = item.matching_dishes.filter((d) => {
                      const base = d.name.replace(/\s*\((Regular|Large|Combo|Special)\)$/i, '').trim().toLowerCase();
                      if (seenBase.has(base)) return false;
                      seenBase.add(base);
                      return true;
                    });
                    const chosen =
                      uniqueFirst.length >= Math.min(4, item.matching_dishes.length)
                        ? uniqueFirst.slice(0, 4)
                        : [...uniqueFirst, ...item.matching_dishes.filter((d) => !uniqueFirst.includes(d))].slice(0, 4);
                    return chosen.map((d) => {
                      const card: DishCardData = {
                        ...d,
                        restaurant_name: item.restaurant.name,
                        restaurant_cuisine: item.restaurant.cuisine,
                        restaurant_rating: item.restaurant.rating,
                        restaurant_city: item.restaurant.city,
                        restaurant_is_open: item.restaurant.is_open,
                      };
                      return (
                        <DishCard
                          key={d.id}
                          dish={card}
                          onAdd={onAddDish}
                          adding={addingDishId === d.id}
                        />
                      );
                    });
                  })()}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Full Restaurant Menu Modal */}
      {selectedRestId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-start justify-between border-b border-[#e4e4e4] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#191919]">
                  {menuData?.restaurant.name || 'Loading menu...'}
                </h3>
                {menuData && (
                  <p className="mt-0.5 text-xs text-[#606060]">
                    {menuData.restaurant.cuisine} · {menuData.restaurant.city} · Hours {menuData.restaurant.open_hours}
                    {!menuData.restaurant.is_open ? ' · Currently Closed' : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => {
                  setSelectedRestId(null);
                  setMenuData(null);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#606060] hover:bg-[#f7f7f7] hover:text-[#191919]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {menuLoading || !menuData ? (
                <div className="space-y-3 py-6">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-16 animate-pulse rounded-lg bg-[#f7f7f7]" />
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-[#efefef]">
                  {menuData.dishes.map((dish) => (
                    <div key={dish.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[#efefef] bg-[#f7f7f7]">
                          {dish.image_url ? (
                            <img
                              src={dish.image_url}
                              alt={dish.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <DishVisual dish={dish} compact />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#191919]">{dish.name}</p>
                          <p className="mt-0.5 text-xs text-[#606060]">
                            {dish.jain_friendly ? 'Jain' : dish.veg_type === 'veg' ? 'Veg' : dish.veg_type === 'egg' ? 'Egg' : 'Non-veg'}
                            {' · '}Spice {dish.spice_level}/5 · {dish.eta_minutes}m · Rating {dish.rating.toFixed(1)}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[#767676]">
                            {dish.allergens === null
                              ? 'Allergens unknown'
                              : dish.allergens.length === 0
                                ? 'No listed allergens'
                                : `Contains: ${dish.allergens.map((a) => a.replace('_', ' ')).join(', ')}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm font-bold text-[#191919] tabular-nums">
                          {formatRupees(dish.price)}
                        </span>
                        <button
                          type="button"
                          disabled={addingDishId === dish.id || !dish.restaurant_is_open}
                          onClick={() => onAddDish(dish)}
                          className="h-8 rounded-full bg-[#eb1700] px-3.5 text-xs font-semibold text-white hover:bg-[#d91400] disabled:bg-[#d4d4d4] disabled:text-[#606060]"
                        >
                          {!dish.restaurant_is_open ? 'Closed' : addingDishId === dish.id ? 'Adding' : 'Add'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
