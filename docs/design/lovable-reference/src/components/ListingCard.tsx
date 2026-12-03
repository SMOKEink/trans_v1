import { Link } from "@tanstack/react-router";
import { Heart, MapPin } from "lucide-react";
import type { ReactElement } from "react";

import { Badge } from "@/components/ui/badge";
import type { ItemCondition, Listing } from "@/lib/marketplace-data";
import { formatMadPrice } from "@/lib/marketplace-data";
import { useMarketplace } from "@/lib/marketplace-store";

function conditionBadgeVariant(condition: ItemCondition): "olive" | "gold" | "secondary" {
  if (condition === "Brand New") {
    return "olive";
  }
  if (condition === "Vintage") {
    return "gold";
  }
  return "secondary";
}

export function ListingCard({ item }: { item: Listing }): ReactElement {
  const { isFavorite, toggleFavorite } = useMarketplace();
  const saved = isFavorite(item.id);

  return (
    <article className="group flex flex-col overflow-hidden rounded-md border border-border bg-card transition-colors hover:border-primary/45">
      <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
        <Link to="/item/$id" params={{ id: item.id }} className="block size-full">
          <img
            src={item.image}
            alt={item.title}
            loading="lazy"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </Link>

        <button
          type="button"
          onClick={() => {
            toggleFavorite(item.id);
          }}
          aria-label={saved ? `Remove ${item.title} from favorites` : `Save ${item.title} to favorites`}
          className="absolute top-2.5 right-2.5 inline-flex size-8 items-center justify-center rounded-md border border-border/70 bg-card/90 text-foreground backdrop-blur-xs transition-colors hover:bg-card"
        >
          <Heart className={saved ? "size-4 fill-primary text-primary" : "size-4"} />
        </button>

        <div className="absolute bottom-2.5 left-2.5">
          <Badge variant={conditionBadgeVariant(item.condition)}>{item.condition}</Badge>
        </div>
      </div>

      <Link to="/item/$id" params={{ id: item.id }} className="flex flex-1 flex-col p-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-lg font-bold text-foreground">{formatMadPrice(item.priceMad)}</span>
          {item.negotiable && (
            <span className="text-xs font-medium text-olive">Negotiable</span>
          )}
        </div>

        <h3 className="mt-1 line-clamp-2 font-sans text-sm font-medium leading-snug text-foreground group-hover:text-primary">
          {item.title}
        </h3>

        <div className="mt-auto flex items-center justify-between pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="size-3.5 shrink-0 text-primary/80" />
            <span className="truncate">
              {item.city}, {item.neighborhood}
            </span>
          </span>
          <span className="shrink-0">{item.postedLabel}</span>
        </div>
      </Link>
    </article>
  );
}