import { Link, createFileRoute } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import type { ReactElement } from "react";

import { ListingCard } from "@/components/ListingCard";
import { Button } from "@/components/ui/button";
import { useMarketplace } from "@/lib/marketplace-store";

export const Route = createFileRoute("/favorites")({
  head: () => ({
    meta: [
      { title: "Saved Favorites — JOTIA Marketplace" },
      {
        name: "description",
        content: "Keep track of your favorite second-hand and vintage finds on JOTIA.",
      },
      { property: "og:title", content: "Saved Favorites — JOTIA Marketplace" },
      {
        property: "og:description",
        content: "Keep track of your favorite second-hand and vintage finds on JOTIA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FavoritesPage,
});

function FavoritesPage(): ReactElement {
  const { listings, favoriteIds } = useMarketplace();
  const savedListings = listings.filter((item) => favoriteIds.includes(item.id));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-semibold text-foreground sm:text-4xl">Favorites</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {savedListings.length} saved {savedListings.length === 1 ? "find" : "finds"}
      </p>

      {savedListings.length > 0 ? (
        <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {savedListings.map((item) => (
            <ListingCard key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-md border border-border bg-card p-12 text-center">
          <Heart className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-4 text-lg font-semibold text-foreground">No saved items yet</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Tap the heart on any item while browsing to bookmark deals for later.
          </p>
          <Button asChild className="mt-6">
            <Link to="/">Explore JOTIA</Link>
          </Button>
        </div>
      )}
    </div>
  );
}