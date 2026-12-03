import { Link, createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import type { ReactElement } from "react";
import { toast } from "sonner";

import { ListingCard } from "@/components/ListingCard";
import { Button } from "@/components/ui/button";
import { useMarketplace } from "@/lib/marketplace-store";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "My Account — JOTIA Marketplace" },
      {
        name: "description",
        content: "Manage your active JOTIA listings, saved favorites, and marketplace profile.",
      },
      { property: "og:title", content: "My Account — JOTIA Marketplace" },
      {
        property: "og:description",
        content: "Manage your active JOTIA listings, saved favorites, and marketplace profile.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AccountPage,
});

function AccountPage(): ReactElement {
  const { listings, favoriteIds, threads, deleteListing } = useMarketplace();
  const userListings = listings.filter((item) => item.isUserListing);

  function handleDelete(itemId: string): void {
    deleteListing(itemId);
    toast.success("Listing removed");
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-border pb-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold text-foreground sm:text-4xl">Karim Benali</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Casablanca, Morocco · Member since 2026
          </p>
        </div>
        <Button asChild>
          <Link to="/sell">
            <Plus className="size-4" />
            <span>Sell an item</span>
          </Link>
        </Button>
      </div>

      <dl className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-md border border-border bg-card p-5">
          <dt className="text-xs font-medium text-muted-foreground uppercase">My Listings</dt>
          <dd className="mt-2 font-display text-3xl font-semibold text-foreground">
            {userListings.length}
          </dd>
        </div>
        <Link
          to="/favorites"
          className="rounded-md border border-border bg-card p-5 transition-colors hover:border-primary/45"
        >
          <dt className="text-xs font-medium text-muted-foreground uppercase">Saved Favorites</dt>
          <dd className="mt-2 font-display text-3xl font-semibold text-foreground">
            {favoriteIds.length}
          </dd>
        </Link>
        <Link
          to="/messages"
          className="rounded-md border border-border bg-card p-5 transition-colors hover:border-primary/45"
        >
          <dt className="text-xs font-medium text-muted-foreground uppercase">Conversations</dt>
          <dd className="mt-2 font-display text-3xl font-semibold text-foreground">
            {threads.length}
          </dd>
        </Link>
      </dl>

      <section className="mt-10">
        <h2 className="text-xl font-semibold text-foreground">Your published listings</h2>
        {userListings.length > 0 ? (
          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {userListings.map((item) => (
              <div key={item.id} className="flex flex-col gap-2">
                <ListingCard item={item} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    handleDelete(item.id);
                  }}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                  <span>Remove listing</span>
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-md border border-border bg-card p-8 text-center">
            <p className="text-sm text-muted-foreground">
              You haven&apos;t posted any items yet. List something you no longer use to reach
              buyers nearby.
            </p>
            <Button asChild variant="outline" className="mt-4">
              <Link to="/sell">Create your first listing</Link>
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}