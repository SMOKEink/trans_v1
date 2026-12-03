import { z } from "zod";

import itemBooksImg from "@/assets/item-books.jpg";
import itemBrassLampImg from "@/assets/item-brass-lamp.jpg";
import itemEspressoImg from "@/assets/item-espresso.jpg";
import itemIphoneImg from "@/assets/item-iphone.jpg";
import itemRugImg from "@/assets/item-rug.jpg";
import itemSneakersImg from "@/assets/item-sneakers.jpg";
import itemVespaImg from "@/assets/item-vespa.jpg";

export const CATEGORY_IDS = [
  "electronics",
  "furniture",
  "fashion",
  "vintage",
  "books",
  "sports",
  "vehicles",
  "appliances",
  "tools",
  "kids",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export const ITEM_CONDITIONS = ["Second-hand", "Vintage", "Brand New"] as const;
export type ItemCondition = (typeof ITEM_CONDITIONS)[number];

export const MOROCCAN_CITIES = [
  "All Morocco",
  "Casablanca",
  "Marrakech",
  "Rabat",
  "Tangier",
  "Fès",
  "Agadir",
  "Meknès",
  "Essaouira",
] as const;

export type MoroccanCity = (typeof MOROCCAN_CITIES)[number];

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  shortLabel: string;
}

export const CATEGORIES: ReadonlyArray<CategoryMeta> = [
  { id: "electronics", label: "Smartphones & Electronics", shortLabel: "Electronics" },
  { id: "furniture", label: "Furniture & Home Decor", shortLabel: "Home & Decor" },
  { id: "fashion", label: "Clothing & Sneakers", shortLabel: "Fashion" },
  { id: "vintage", label: "Vintage & Antiques", shortLabel: "Vintage" },
  { id: "books", label: "Books", shortLabel: "Books" },
  { id: "sports", label: "Sports Equipment", shortLabel: "Sports" },
  { id: "vehicles", label: "Cars & Motorcycles", shortLabel: "Vehicles" },
  { id: "appliances", label: "Household Appliances", shortLabel: "Appliances" },
  { id: "tools", label: "Tools", shortLabel: "Tools" },
  { id: "kids", label: "Children's Products", shortLabel: "Kids" },
];

export const listingSchema = z.object({
  id: z.string(),
  title: z.string(),
  priceMad: z.number(),
  negotiable: z.boolean(),
  condition: z.enum(ITEM_CONDITIONS),
  category: z.enum(CATEGORY_IDS),
  city: z.string(),
  neighborhood: z.string(),
  image: z.string(),
  description: z.string(),
  sellerName: z.string(),
  sellerSince: z.string(),
  postedLabel: z.string(),
  isUserListing: z.boolean(),
});

export type Listing = z.infer<typeof listingSchema>;

export const chatMessageSchema = z.object({
  id: z.string(),
  sender: z.enum(["me", "seller"]),
  text: z.string(),
  offerPriceMad: z.number().optional(),
  sentLabel: z.string(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const conversationThreadSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  itemTitle: z.string(),
  itemImage: z.string(),
  itemPriceMad: z.number(),
  sellerName: z.string(),
  city: z.string(),
  unread: z.boolean(),
  messages: z.array(chatMessageSchema),
});

export type ConversationThread = z.infer<typeof conversationThreadSchema>;

export const SAMPLE_PHOTO_OPTIONS: ReadonlyArray<{ label: string; src: string }> = [
  { label: "Smartphone", src: itemIphoneImg },
  { label: "Berber Rug", src: itemRugImg },
  { label: "Retro Sneakers", src: itemSneakersImg },
  { label: "Brass Lantern", src: itemBrassLampImg },
  { label: "Classic Scooter", src: itemVespaImg },
  { label: "Literature Books", src: itemBooksImg },
  { label: "Espresso Machine", src: itemEspressoImg },
];

export const INITIAL_LISTINGS: ReadonlyArray<Listing> = [
  {
    id: "j-101",
    title: "Handwoven Beni Ourain Wool Rug (240 × 160 cm)",
    priceMad: 2800,
    negotiable: true,
    condition: "Vintage",
    category: "furniture",
    city: "Marrakech",
    neighborhood: "Guéliz",
    image: itemRugImg,
    description:
      "Authentic 1990s Middle Atlas wool rug with warm charcoal diamond motifs. Professionally cleaned and ready for a living room or riad salon.",
    sellerName: "Salma Kettani",
    sellerSince: "2023",
    postedLabel: "2h ago",
    isUserListing: false,
  },
  {
    id: "j-102",
    title: "iPhone 14 Pro 256 GB — Graphite, 92% Battery",
    priceMad: 6900,
    negotiable: true,
    condition: "Second-hand",
    category: "electronics",
    city: "Casablanca",
    neighborhood: "Maârif",
    image: itemIphoneImg,
    description:
      "Clean condition with original box and USB-C cable. Always kept in a protective case with no screen scratches. Hand-to-hand handover in Maârif.",
    sellerName: "Youssef Berrada",
    sellerSince: "2022",
    postedLabel: "3h ago",
    isUserListing: false,
  },
  {
    id: "j-103",
    title: "Hand-Pierced Fès Brass Lantern & Engraved Teapot Set",
    priceMad: 950,
    negotiable: true,
    condition: "Vintage",
    category: "vintage",
    city: "Fès",
    neighborhood: "Ville Nouvelle",
    image: itemBrassLampImg,
    description:
      "Family-kept solid brass lantern with fine geometric fretwork and matching traditional teapot. Rich natural patina, ideal for warm evening light.",
    sellerName: "Nadia Mansouri",
    sellerSince: "2024",
    postedLabel: "5h ago",
    isUserListing: false,
  },
  {
    id: "j-104",
    title: "Retro Suede Running Sneakers — Size 42 EU",
    priceMad: 520,
    negotiable: false,
    condition: "Second-hand",
    category: "fashion",
    city: "Rabat",
    neighborhood: "Agdal",
    image: itemSneakersImg,
    description:
      "Worn twice indoors. Cream and olive suede upper with clean gum sole. Selling because I need half a size up.",
    sellerName: "Hamza El Idrissi",
    sellerSince: "2024",
    postedLabel: "6h ago",
    isUserListing: false,
  },
  {
    id: "j-105",
    title: "Classic Olive 125cc City Scooter — Low Mileage",
    priceMad: 16_500,
    negotiable: true,
    condition: "Second-hand",
    category: "vehicles",
    city: "Tangier",
    neighborhood: "Malabata",
    image: itemVespaImg,
    description:
      "Well-maintained 2021 city scooter with 4,800 km, fresh oil change, and Moroccan registration papers in order. Smooth for daily coastal commutes.",
    sellerName: "Omar Lahlou",
    sellerSince: "2023",
    postedLabel: "1d ago",
    isUserListing: false,
  },
  {
    id: "j-106",
    title: "Brushed Steel Home Espresso Machine + Wood Portafilter",
    priceMad: 1950,
    negotiable: true,
    condition: "Brand New",
    category: "appliances",
    city: "Casablanca",
    neighborhood: "Anfa",
    image: itemEspressoImg,
    description:
      "Unopened wedding gift with 15-bar Italian pump, steam wand, and walnut portafilter handle. Includes stainless tamper.",
    sellerName: "Amina Radi",
    sellerSince: "2025",
    postedLabel: "1d ago",
    isUserListing: false,
  },
  {
    id: "j-107",
    title: "Bundle of 9 Classic Moroccan & French Literature Books",
    priceMad: 260,
    negotiable: true,
    condition: "Second-hand",
    category: "books",
    city: "Rabat",
    neighborhood: "Hassan",
    image: itemBooksImg,
    description:
      "Curated stack including Tahar Ben Jelloun, Driss Chraïbi, and Arabic poetry editions. Crisp pages, no markings.",
    sellerName: "Mehdi Sqalli",
    sellerSince: "2023",
    postedLabel: "2d ago",
    isUserListing: false,
  },
];

export const INITIAL_THREADS: ReadonlyArray<ConversationThread> = [
  {
    id: "thread-j-101",
    itemId: "j-101",
    itemTitle: "Handwoven Beni Ourain Wool Rug (240 × 160 cm)",
    itemImage: itemRugImg,
    itemPriceMad: 2800,
    sellerName: "Salma Kettani",
    city: "Marrakech",
    unread: true,
    messages: [
      {
        id: "m-1",
        sender: "me",
        text: "Salam Salma! Is the Beni Ourain rug still available? Would you consider 2,500 DH if I pick it up in Guéliz tomorrow?",
        offerPriceMad: 2500,
        sentLabel: "Yesterday",
      },
      {
        id: "m-2",
        sender: "seller",
        text: "Wa alaykoum salam! Yes it is still available. I can meet you at 2,600 DH — let me know what time works.",
        sentLabel: "2h ago",
      },
    ],
  },
  {
    id: "thread-j-103",
    itemId: "j-103",
    itemTitle: "Hand-Pierced Fès Brass Lantern & Engraved Teapot Set",
    itemImage: itemBrassLampImg,
    itemPriceMad: 950,
    sellerName: "Nadia Mansouri",
    city: "Fès",
    unread: false,
    messages: [
      {
        id: "m-3",
        sender: "me",
        text: "Hello Nadia, can you ship the lantern set to Casablanca via CTM or Amana?",
        sentLabel: "2d ago",
      },
      {
        id: "m-4",
        sender: "seller",
        text: "Yes, I wrap brass pieces carefully and can send via Amana with tracking.",
        sentLabel: "1d ago",
      },
    ],
  },
];

export interface ListingFilters {
  query: string;
  city: string;
  category: CategoryId | "all";
  condition: ItemCondition | "all";
}

export function formatMadPrice(priceMad: number): string {
  const rounded = Math.round(priceMad);
  const formatted = rounded.toString().replaceAll(/\B(?=(\d{3})+(?!\d))/gu, " ");
  return `${formatted} DH`;
}

export function getCategoryLabel(categoryId: CategoryId): string {
  const found = CATEGORIES.find((category) => category.id === categoryId);
  return found === undefined ? categoryId : found.label;
}

export function filterListings(
  listings: ReadonlyArray<Listing>,
  filters: ListingFilters,
): Array<Listing> {
  const normalizedQuery = filters.query.trim().toLowerCase();
  return listings.filter((item) => {
    if (filters.city !== "All Morocco" && item.city !== filters.city) {
      return false;
    }
    if (filters.category !== "all" && item.category !== filters.category) {
      return false;
    }
    if (filters.condition !== "all" && item.condition !== filters.condition) {
      return false;
    }
    if (normalizedQuery.length > 0) {
      const haystack = `${item.title} ${item.description} ${item.city} ${item.neighborhood} ${getCategoryLabel(item.category)}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });
}

export interface NewListingInput {
  title: string;
  priceMad: number;
  negotiable: boolean;
  condition: ItemCondition;
  category: CategoryId;
  city: string;
  neighborhood: string;
  description: string;
  image: string;
}

export function validateNewListingInput(input: {
  title: string;
  priceText: string;
  city: string;
  description: string;
}): string | null {
  if (input.title.trim().length < 3) {
    return "Enter a title of at least 3 characters.";
  }
  const parsedPrice = Number(input.priceText);
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 10_000_000) {
    return "Enter a valid price in DH greater than 0.";
  }
  if (input.city.trim().length === 0 || input.city === "All Morocco") {
    return "Select the Moroccan city where the item is located.";
  }
  if (input.description.trim().length < 10) {
    return "Add a short description (at least 10 characters).";
  }
  return null;
}