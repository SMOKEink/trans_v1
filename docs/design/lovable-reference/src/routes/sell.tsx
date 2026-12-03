import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import type { ChangeEvent, ReactElement, SyntheticEvent } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { CategoryId, ItemCondition } from "@/lib/marketplace-data";
import {
  CATEGORIES,
  ITEM_CONDITIONS,
  MOROCCAN_CITIES,
  SAMPLE_PHOTO_OPTIONS,
  validateNewListingInput,
} from "@/lib/marketplace-data";
import { useMarketplace } from "@/lib/marketplace-store";

export const Route = createFileRoute("/sell")({
  head: () => ({
    meta: [
      { title: "Sell an Item — JOTIA Marketplace" },
      {
        name: "description",
        content: "List your second-hand, vintage, or brand-new item on JOTIA in under a minute.",
      },
      { property: "og:title", content: "Sell an Item — JOTIA Marketplace" },
      {
        property: "og:description",
        content: "Turn unused belongings into cash across Morocco on JOTIA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SellPage,
});

const SELLABLE_CITIES = MOROCCAN_CITIES.filter((city) => city !== "All Morocco");

function SellPage(): ReactElement {
  const { addListing } = useMarketplace();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<CategoryId>("electronics");
  const [condition, setCondition] = useState<ItemCondition>("Second-hand");
  const [priceText, setPriceText] = useState("");
  const [negotiable, setNegotiable] = useState(true);
  const [city, setCity] = useState("Casablanca");
  const [neighborhood, setNeighborhood] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState(SAMPLE_PHOTO_OPTIONS[0]?.src ?? "");
  const [error, setError] = useState<string | null>(null);

  function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const parsed = z.string().safeParse(reader.result);
      if (parsed.success) {
        setImage(parsed.data);
      }
    });
    reader.readAsDataURL(file);
  }

  function handleCategoryChange(value: string): void {
    const matched = CATEGORIES.find((entry) => entry.id === value);
    if (matched !== undefined) {
      setCategory(matched.id);
    }
  }

  function handleConditionChange(value: string): void {
    const matched = ITEM_CONDITIONS.find((entry) => entry === value);
    if (matched !== undefined) {
      setCondition(matched);
    }
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const validationError = validateNewListingInput({ title, priceText, city, description });
    if (validationError !== null) {
      setError(validationError);
      return;
    }
    setError(null);

    const created = addListing({
      title,
      priceMad: Number(priceText),
      negotiable,
      condition,
      category,
      city,
      neighborhood,
      description,
      image,
    });
    toast.success("Your item is now live on JOTIA");
    void navigate({ to: "/item/$id", params: { id: created.id } });
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-semibold text-foreground sm:text-4xl">Sell an item</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Give your belongings a second life and reach buyers across Morocco.
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-8 space-y-6 rounded-md border border-border bg-card p-6 sm:p-8"
      >
        <div className="space-y-2">
          <Label htmlFor="listing-title">Item title</Label>
          <Input
            id="listing-title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
            placeholder="e.g. Vintage Moroccan Cedar Coffee Table"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="listing-category">Category</Label>
            <select
              id="listing-category"
              value={category}
              onChange={(event) => {
                handleCategoryChange(event.target.value);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            >
              {CATEGORIES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="listing-condition">Condition</Label>
            <select
              id="listing-condition"
              value={condition}
              onChange={(event) => {
                handleConditionChange(event.target.value);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            >
              {ITEM_CONDITIONS.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="listing-price">Price (DH)</Label>
            <Input
              id="listing-price"
              type="number"
              min={1}
              value={priceText}
              onChange={(event) => {
                setPriceText(event.target.value);
              }}
              placeholder="850"
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border bg-background px-4 py-2.5 sm:mt-6">
            <div>
              <Label htmlFor="listing-negotiable" className="text-sm font-medium">
                Open to offers
              </Label>
              <p className="text-xs text-muted-foreground">Let buyers negotiate the price</p>
            </div>
            <Switch
              id="listing-negotiable"
              checked={negotiable}
              onCheckedChange={setNegotiable}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="listing-city">City</Label>
            <select
              id="listing-city"
              value={city}
              onChange={(event) => {
                setCity(event.target.value);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            >
              {SELLABLE_CITIES.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="listing-neighborhood">Neighborhood (optional)</Label>
            <Input
              id="listing-neighborhood"
              value={neighborhood}
              onChange={(event) => {
                setNeighborhood(event.target.value);
              }}
              placeholder="e.g. Maârif, Guéliz, Agdal"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="listing-description">Description</Label>
          <Textarea
            id="listing-description"
            rows={4}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
            }}
            placeholder="Describe condition, dimensions, age, and preferred pickup spot..."
          />
        </div>

        <div className="space-y-3">
          <Label>Photo</Label>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <img
              src={image}
              alt="Listing preview"
              className="aspect-[4/3] w-full rounded-md border border-border object-cover sm:w-44"
            />
            <div className="flex-1 space-y-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-secondary">
                <Upload className="size-4 text-primary" />
                <span>Upload your own photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">Or pick a sample photo:</p>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_PHOTO_OPTIONS.map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => {
                        setImage(option.src);
                      }}
                      className={
                        image === option.src
                          ? "rounded-md border border-primary bg-secondary px-2.5 py-1 text-xs font-medium text-primary"
                          : "rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {error !== null && <p className="text-sm font-medium text-destructive">{error}</p>}

        <div className="flex justify-end border-t border-border pt-4">
          <Button type="submit" size="lg">
            Publish listing
          </Button>
        </div>
      </form>
    </div>
  );
}