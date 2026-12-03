import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Armchair,
  Baby,
  Bike,
  BookOpen,
  Car,
  Compass,
  Lamp,
  Refrigerator,
  Shirt,
  Smartphone,
  Wrench,
  X,
} from "lucide-react";
import type { ReactElement } from "react";
import { useMemo, useState } from "react";

import zelligePhoto from "@/assets/moroccan-zellige.jpg.asset.json";
import { ListingCard } from "@/components/ListingCard";
import { Button } from "@/components/ui/button";
import type { CategoryId, ItemCondition } from "@/lib/marketplace-data";
import {
  CATEGORIES,
  ITEM_CONDITIONS,
  filterListings,
  getCategoryLabel,
} from "@/lib/marketplace-data";
import { useMarketplace } from "@/lib/marketplace-store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "JOTIA — Buy, Sell & Discover Unique Finds Across Morocco" },
      {
        name: "description",
        content:
          "Your favorite marketplace, with the soul of a Moroccan souk. Browse second-hand, vintage, and brand-new deals near you.",
      },
      { property: "og:title", content: "JOTIA — Morocco's Next-Generation Marketplace" },
      {
        property: "og:description",
        content: "Your favorite marketplace, with the soul of a Moroccan souk.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function renderCategoryIcon(categoryId: CategoryId): ReactElement {
  switch (categoryId) {
    case "electronics":
      return <Smartphone className="size-4" />;
    case "furniture":
      return <Armchair className="size-4" />;
    case "fashion":
      return <Shirt className="size-4" />;
    case "vintage":
      return <Lamp className="size-4" />;
    case "books":
      return <BookOpen className="size-4" />;
    case "sports":
      return <Bike className="size-4" />;
    case "vehicles":
      return <Car className="size-4" />;
    case "appliances":
      return <Refrigerator className="size-4" />;
    case "tools":
      return <Wrench className="size-4" />;
    case "kids":
      return <Baby className="size-4" />;
    default:
      return <Compass className="size-4" />;
  }
}

function Index(): ReactElement {
  const {
    listings,
    searchQuery,
    selectedCity,
    selectedCategory,
    setSearchQuery,
    setSelectedCity,
    setSelectedCategory,
  } = useMarketplace();
  const [conditionFilter, setConditionFilter] = useState<ItemCondition | "all">("all");

  const filteredListings = useMemo(
    () =>
      filterListings(listings, {
        query: searchQuery,
        city: selectedCity,
        category: selectedCategory,
        condition: conditionFilter,
      }),
    [listings, searchQuery, selectedCity, selectedCategory, conditionFilter],
  );

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCity !== "All Morocco" ||
    selectedCategory !== "all" ||
    conditionFilter !== "all";

  function resetFilters(): void {
    setSearchQuery("");
    setSelectedCity("All Morocco");
    setSelectedCategory("all");
    setConditionFilter("all");
  }

  return (
    <div>
      {/* Full-bleed photograph of Moroccan zellige */}
      <section className="relative isolate overflow-hidden bg-foreground">
        <img
          src={zelligePhoto.url}
          alt="Green, red, black, and white geometric zellige mosaic at the Ben Youssef Madrasa in Marrakech"
          className="absolute inset-0 -z-20 size-full object-cover object-center"
        />
        <div aria-hidden="true" className="hero-scrim absolute inset-0 -z-10" />

        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-hero-muted uppercase">
              Morocco&apos;s Modern Souk · <span className="font-arabic">جوطية</span>
            </p>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.05] text-hero-ink sm:text-6xl lg:text-7xl">
              Treasures waiting for a second life.
            </h1>
            <p className="mt-4 max-w-xl text-base text-hero-muted sm:text-lg">
              Your favorite marketplace, with the soul of a Moroccan souk. Buy smart, negotiate
              directly, and sell what you no longer use across Morocco.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button asChild variant="hero" size="lg">
                <a href="#marketplace-feed">Explore finds</a>
              </Button>
              <Button asChild variant="hero-outline" size="lg">
                <Link to="/sell">Sell an item</Link>
              </Button>
            </div>
          </div>
        </div>
        <p className="absolute right-4 bottom-3 text-[10px] text-hero-ink sm:right-6">
          Zellige photo: {" "}
          <a
            href="https://commons.wikimedia.org/wiki/File:Mosa%C3%AFc_in_the_Ben_Youssef_Madrasa,_Morocco_(2).jpg"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            M0tty
          </a>
          {" · "}
          <a
            href="https://creativecommons.org/licenses/by-sa/3.0/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            CC BY-SA 3.0
          </a>
        </p>
      </section>

      {/* Category Strip */}
      <section aria-label="Marketplace categories" className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-1 overflow-x-auto py-3">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("all");
              }}
              className={
                selectedCategory === "all"
                  ? "inline-flex shrink-0 items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground"
                  : "inline-flex shrink-0 items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              }
            >
              <Compass className="size-4" />
              <span>All Finds</span>
            </button>

            {CATEGORIES.map((category) => {
              const active = selectedCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(category.id);
                  }}
                  className={
                    active
                      ? "inline-flex shrink-0 items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground"
                      : "inline-flex shrink-0 items-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  }
                >
                  {renderCategoryIcon(category.id)}
                  <span>{category.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Marketplace Feed */}
      <section id="marketplace-feed" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-foreground sm:text-3xl">
              {selectedCategory === "all"
                ? `Fresh finds in ${selectedCity}`
                : `${getCategoryLabel(selectedCategory)} in ${selectedCity}`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {filteredListings.length}{" "}
              {filteredListings.length === 1 ? "item" : "items"} available to browse and negotiate
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConditionFilter("all");
              }}
              className={
                conditionFilter === "all"
                  ? "rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background"
                  : "rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
              }
            >
              All conditions
            </button>
            {ITEM_CONDITIONS.map((condition) => (
              <button
                key={condition}
                type="button"
                onClick={() => {
                  setConditionFilter(condition);
                }}
                className={
                  conditionFilter === condition
                    ? "rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background"
                    : "rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
                }
              >
                {condition}
              </button>
            ))}
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="h-8 gap-1 px-2">
                <X className="size-3.5" />
                Reset
              </Button>
            )}
          </div>
        </div>

        {filteredListings.length > 0 ? (
          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredListings.map((item) => (
              <ListingCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <div className="mt-10 rounded-md border border-border bg-card p-10 text-center">
            <h3 className="text-lg font-semibold text-foreground">No matching items found</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Try widening your search or switching back to All Morocco.
            </p>
            <Button variant="outline" onClick={resetFilters} className="mt-5">
              Clear all filters
            </Button>
          </div>
        )}
      </section>

      {/* Souk Promise Band */}
      <section className="border-t border-border bg-sand/70">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
          <div>
            <h3 className="text-lg font-semibold text-foreground">Buy smart, near you</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Meet neighbors in Casablanca, Marrakech, Rabat, Tangier, or Fès and inspect items in
              person before paying.
            </p>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">Negotiate like the souk</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Make a respectful price offer directly inside any listing and agree on a fair deal in
              seconds.
            </p>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-foreground">Give objects a second life</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Turn unused electronics, furniture, books, or vintage pieces into cash in under a
              minute.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
