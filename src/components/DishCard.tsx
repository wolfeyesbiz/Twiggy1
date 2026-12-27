import { useEffect, useState } from 'react';
import { Clock, Flame, Plus, Star } from 'lucide-react';
import type { DishCardData } from '../types';
import { formatRupees } from '../lib/api';
import { DishVisual } from './DishVisual';

interface DishCardProps {
  dish: DishCardData;
  onAdd: (dish: DishCardData) => void;
  adding?: boolean;
}

export function DishCard({ dish, onAdd, adding = false }: DishCardProps) {
  const [imgStage, setImgStage] = useState<'primary' | 'svg' | 'motif'>('primary');

  useEffect(() => {
    setImgStage('primary');
  }, [dish.id, dish.image_url]);

  const svgFallback = `/assets/menu-images/dishes/${dish.id}.svg`;
  const activeSrc =
    imgStage === 'primary'
      ? dish.image_url || svgFallback
      : imgStage === 'svg'
        ? svgFallback
        : '';

  const dietText = dish.jain_friendly
    ? 'Jain'
    : dish.veg_type === 'veg'
      ? 'Veg'
      : dish.veg_type === 'egg'
        ? 'Egg'
        : 'Non-veg';

  const dietColor =
    dish.veg_type === 'veg'
      ? 'text-[#1d8f1d]'
      : dish.veg_type === 'egg'
        ? 'text-[#8f5600]'
        : 'text-[#b71000]';

  const allergenText =
    dish.allergens === null
      ? 'Allergens unknown'
      : dish.allergens.length === 0
        ? 'No listed allergens'
        : `Contains: ${dish.allergens.map((a) => a.replace('_', ' ')).join(', ')}`;

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-[#e4e4e4] bg-white transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-sm">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#f7f7f7]">
        {activeSrc ? (
          <img
            src={activeSrc}
            alt={dish.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => {
              if (imgStage === 'primary' && activeSrc !== svgFallback) {
                setImgStage('svg');
              } else {
                setImgStage('motif');
              }
            }}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <DishVisual dish={dish} />
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs text-[#606060]">
          <span className="truncate font-medium">{dish.restaurant_name}</span>
          <span className="flex shrink-0 items-center gap-1 font-medium text-[#191919] tabular-nums">
            <Star className="h-3 w-3 fill-[#191919] text-[#191919]" />
            {dish.rating.toFixed(1)}
          </span>
        </div>

        <h4 className="mt-1 line-clamp-1 text-[15px] font-bold leading-snug text-[#191919]">
          {dish.name}
        </h4>

        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#606060]">
          <span className={`font-semibold ${dietColor}`}>{dietText}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            <Flame className="h-3 w-3 text-[#eb1700]" />
            Spice {dish.spice_level}/5
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-0.5 tabular-nums">
            <Clock className="h-3 w-3" />
            {dish.eta_minutes}m
          </span>
        </div>

        <p className="mt-1.5 line-clamp-1 text-[11px] text-[#767676]">{allergenText}</p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="text-[15px] font-bold text-[#191919] tabular-nums">
            {formatRupees(dish.price)}
          </span>
          <button
            type="button"
            disabled={adding || !dish.restaurant_is_open}
            onClick={() => onAdd(dish)}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#eb1700] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#d91400] active:bg-[#b71000] disabled:cursor-not-allowed disabled:bg-[#d4d4d4] disabled:text-[#606060]"
          >
            <Plus className="h-3.5 w-3.5" />
            {adding ? 'Adding' : !dish.restaurant_is_open ? 'Closed' : 'Add'}
          </button>
        </div>
      </div>
    </article>
  );
}
