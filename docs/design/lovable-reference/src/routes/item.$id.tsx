import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Heart, MapPin, MessageCircle, Tag } from "lucide-react";
import type { ReactElement, SyntheticEvent } from "react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatMadPrice, getCategoryLabel } from "@/lib/marketplace-data";
import { useMarketplace } from "@/lib/marketplace-store";

export const Route = createFileRoute("/item/$id")({
  head: () => ({
    meta: [
      { title: "Item Details — JOTIA Marketplace" },
      {
        name: "description",
        content: "View item details, make a price offer, or message the seller on JOTIA.",
      },
      { property: "og:title", content: "Item Details — JOTIA Marketplace" },
      {
        property: "og:description",
        content: "View item details, make a price offer, or message the seller on JOTIA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ItemDetailPage,
});

function ItemDetailPage(): ReactElement {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { listings, isFavorite, toggleFavorite, sendMessage } = useMarketplace();
  const item = listings.find((entry) => entry.id === id);

  const [offerText, setOfferText] = useState("");
  const [messageText, setMessageText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  if (item === undefined) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold text-foreground">Listing not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This item may have been sold or removed by the seller.
        </p>
        <Button asChild className="mt-6">
          <Link to="/">Back to marketplace</Link>
        </Button>
      </div>
    );
  }

  const saved = isFavorite(item.id);

  function handleSendInquiry(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (item === undefined) {
      return;
    }
    setFormError(null);

    const trimmedOffer = offerText.trim();
    let parsedOffer: number | undefined;
    if (trimmedOffer.length > 0) {
      const num = Number(trimmedOffer);
      if (!Number.isFinite(num) || num <= 0) {
        setFormError("Enter a valid offer amount in DH.");
        return;
      }
      parsedOffer = Math.round(num);
    }

    const trimmedMessage = messageText.trim();
    if (trimmedMessage.length === 0 && parsedOffer === undefined) {
      setFormError("Write a short message or enter an offer price.");
      return;
    }

    const finalMessage =
      trimmedMessage.length > 0
        ? trimmedMessage
        : `Salam ${item.sellerName}! Would you accept ${formatMadPrice(parsedOffer ?? item.priceMad)}?`;

    sendMessage(item, finalMessage, parsedOffer);
    toast.success("Message sent to seller");
    void navigate({ to: "/messages" });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to all finds
      </Link>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-md border border-border bg-secondary">
            <img
              src={item.image}
              alt={item.title}
              className="aspect-[4/3] w-full object-cover"
            />
          </div>

          <div className="mt-6 rounded-md border border-border bg-card p-6">
            <h2 className="text-lg font-semibold text-foreground">About this item</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Category</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {getCategoryLabel(item.category)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Condition</dt>
                <dd className="mt-0.5 font-medium text-foreground">{item.condition}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-5">
          <div className="rounded-md border border-border bg-card p-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={item.condition === "Vintage" ? "gold" : "olive"}>
                {item.condition}
              </Badge>
              {item.negotiable && <Badge variant="secondary">Negotiable</Badge>}
            </div>

            <h1 className="mt-3 text-2xl font-semibold leading-snug text-foreground">
              {item.title}
            </h1>

            <p className="mt-3 text-3xl font-bold text-primary">{formatMadPrice(item.priceMad)}</p>

            <div className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-4 text-primary" />
              <span>
                {item.city}, {item.neighborhood} · Posted {item.postedLabel}
              </span>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
              <div>
                <p className="text-sm font-semibold text-foreground">{item.sellerName}</p>
                <p className="text-xs text-muted-foreground">
                  JOTIA member since {item.sellerSince}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  toggleFavorite(item.id);
                }}
              >
                <Heart className={saved ? "size-4 fill-primary text-primary" : "size-4"} />
                <span>{saved ? "Saved" : "Save"}</span>
              </Button>
            </div>
          </div>

          {/* Negotiate & Message Seller */}
          <form
            onSubmit={handleSendInquiry}
            className="rounded-md border border-border bg-card p-6"
          >
            <h2 className="text-base font-semibold text-foreground">
              {item.negotiable ? "Make an offer or message seller" : "Message seller"}
            </h2>

            {item.negotiable && (
              <div className="mt-4">
                <label htmlFor="offer-price" className="text-xs font-medium text-muted-foreground">
                  Your offer in DH (optional)
                </label>
                <div className="relative mt-1.5">
                  <Tag className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="offer-price"
                    type="number"
                    min={1}
                    value={offerText}
                    onChange={(event) => {
                      setOfferText(event.target.value);
                    }}
                    placeholder={`e.g. ${Math.round(item.priceMad * 0.9)}`}
                    className="pl-9"
                  />
                </div>
              </div>
            )}

            <div className="mt-4">
              <label htmlFor="seller-message" className="text-xs font-medium text-muted-foreground">
                Message to {item.sellerName}
              </label>
              <Textarea
                id="seller-message"
                rows={3}
                value={messageText}
                onChange={(event) => {
                  setMessageText(event.target.value);
                }}
                placeholder="Salam! Is this item still available? Where can we meet?"
                className="mt-1.5"
              />
            </div>

            {formError !== null && (
              <p className="mt-2 text-xs font-medium text-destructive">{formError}</p>
            )}

            <Button type="submit" className="mt-4 w-full">
              <MessageCircle className="size-4" />
              <span>Send to {item.sellerName}</span>
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}