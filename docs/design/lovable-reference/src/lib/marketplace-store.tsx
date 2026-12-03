import type { ReactElement, ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { z } from "zod";

import type {
  CategoryId,
  ChatMessage,
  ConversationThread,
  Listing,
  NewListingInput,
} from "./marketplace-data";
import {
  INITIAL_LISTINGS,
  INITIAL_THREADS,
  conversationThreadSchema,
  listingSchema,
} from "./marketplace-data";

const LISTINGS_KEY = "jotia:listings:v1";
const FAVORITES_KEY = "jotia:favorites:v1";
const THREADS_KEY = "jotia:threads:v1";

const listingsArraySchema = z.array(listingSchema);
const stringArraySchema = z.array(z.string());
const threadsArraySchema = z.array(conversationThreadSchema);

function readStored<T>(key: string, schema: z.ZodType<T>, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    const result = schema.safeParse(parsed);
    return result.success ? result.data : fallback;
  } catch {
    return fallback;
  }
}

type StoredMarketplacePayload =
  | ReadonlyArray<Listing>
  | ReadonlyArray<string>
  | ReadonlyArray<ConversationThread>;

function writeStored(key: string, value: StoredMarketplacePayload): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in private browsing modes.
  }
}

export interface MarketplaceContextValue {
  listings: ReadonlyArray<Listing>;
  favoriteIds: ReadonlyArray<string>;
  threads: ReadonlyArray<ConversationThread>;
  searchQuery: string;
  selectedCity: string;
  selectedCategory: CategoryId | "all";
  setSearchQuery: (query: string) => void;
  setSelectedCity: (city: string) => void;
  setSelectedCategory: (category: CategoryId | "all") => void;
  toggleFavorite: (itemId: string) => void;
  isFavorite: (itemId: string) => boolean;
  addListing: (input: NewListingInput) => Listing;
  deleteListing: (itemId: string) => void;
  sendMessage: (item: Listing, text: string, offerPriceMad?: number) => string;
  replyToThread: (threadId: string, text: string, offerPriceMad?: number) => void;
  markThreadRead: (threadId: string) => void;
  unreadCount: number;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function MarketplaceProvider({ children }: { children: ReactNode }): ReactElement {
  const [listings, setListings] = useState<Array<Listing>>([...INITIAL_LISTINGS]);
  const [favoriteIds, setFavoriteIds] = useState<Array<string>>(["j-101", "j-103"]);
  const [threads, setThreads] = useState<Array<ConversationThread>>([...INITIAL_THREADS]);
  const [hydrated, setHydrated] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCity, setSelectedCity] = useState("All Morocco");
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | "all">("all");

  useEffect(() => {
    setListings(readStored(LISTINGS_KEY, listingsArraySchema, [...INITIAL_LISTINGS]));
    setFavoriteIds(readStored(FAVORITES_KEY, stringArraySchema, ["j-101", "j-103"]));
    setThreads(readStored(THREADS_KEY, threadsArraySchema, [...INITIAL_THREADS]));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    writeStored(LISTINGS_KEY, listings);
  }, [hydrated, listings]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    writeStored(FAVORITES_KEY, favoriteIds);
  }, [hydrated, favoriteIds]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    writeStored(THREADS_KEY, threads);
  }, [hydrated, threads]);

  const toggleFavorite = useCallback((itemId: string): void => {
    setFavoriteIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [itemId, ...prev],
    );
  }, []);

  const isFavorite = useCallback(
    (itemId: string): boolean => favoriteIds.includes(itemId),
    [favoriteIds],
  );

  const addListing = useCallback((input: NewListingInput): Listing => {
    const created: Listing = {
      id: `j-${Date.now()}`,
      title: input.title.trim(),
      priceMad: Math.round(input.priceMad),
      negotiable: input.negotiable,
      condition: input.condition,
      category: input.category,
      city: input.city,
      neighborhood: input.neighborhood.trim().length > 0 ? input.neighborhood.trim() : "City Center",
      image: input.image,
      description: input.description.trim(),
      sellerName: "Karim Benali",
      sellerSince: "2026",
      postedLabel: "Just now",
      isUserListing: true,
    };
    setListings((prev) => [created, ...prev]);
    return created;
  }, []);

  const deleteListing = useCallback((itemId: string): void => {
    setListings((prev) => prev.filter((item) => item.id !== itemId));
    setFavoriteIds((prev) => prev.filter((id) => id !== itemId));
  }, []);

  const sendMessage = useCallback(
    (item: Listing, text: string, offerPriceMad?: number): string => {
      const threadId = `thread-${item.id}`;
      const msgId = `msg-${Date.now()}`;
      const newMsg: ChatMessage =
        offerPriceMad === undefined
          ? { id: msgId, sender: "me", text: text.trim(), sentLabel: "Just now" }
          : { id: msgId, sender: "me", text: text.trim(), offerPriceMad, sentLabel: "Just now" };

      setThreads((prev) => {
        const existing = prev.find((t) => t.id === threadId);
        if (existing !== undefined) {
          return [
            { ...existing, unread: false, messages: [...existing.messages, newMsg] },
            ...prev.filter((t) => t.id !== threadId),
          ];
        }
        const created: ConversationThread = {
          id: threadId,
          itemId: item.id,
          itemTitle: item.title,
          itemImage: item.image,
          itemPriceMad: item.priceMad,
          sellerName: item.sellerName,
          city: item.city,
          unread: false,
          messages: [newMsg],
        };
        return [created, ...prev];
      });
      return threadId;
    },
    [],
  );

  const replyToThread = useCallback(
    (threadId: string, text: string, offerPriceMad?: number): void => {
      const msgId = `msg-${Date.now()}`;
      const newMsg: ChatMessage =
        offerPriceMad === undefined
          ? { id: msgId, sender: "me", text: text.trim(), sentLabel: "Just now" }
          : { id: msgId, sender: "me", text: text.trim(), offerPriceMad, sentLabel: "Just now" };
      setThreads((prev) =>
        prev.map((thread) =>
          thread.id === threadId
            ? { ...thread, unread: false, messages: [...thread.messages, newMsg] }
            : thread,
        ),
      );
    },
    [],
  );

  const markThreadRead = useCallback((threadId: string): void => {
    setThreads((prev) =>
      prev.map((thread) => (thread.id === threadId ? { ...thread, unread: false } : thread)),
    );
  }, []);

  const unreadCount = useMemo(
    () => threads.filter((thread) => thread.unread).length,
    [threads],
  );

  const value = useMemo<MarketplaceContextValue>(
    () => ({
      listings,
      favoriteIds,
      threads,
      searchQuery,
      selectedCity,
      selectedCategory,
      setSearchQuery,
      setSelectedCity,
      setSelectedCategory,
      toggleFavorite,
      isFavorite,
      addListing,
      deleteListing,
      sendMessage,
      replyToThread,
      markThreadRead,
      unreadCount,
    }),
    [
      listings,
      favoriteIds,
      threads,
      searchQuery,
      selectedCity,
      selectedCategory,
      toggleFavorite,
      isFavorite,
      addListing,
      deleteListing,
      sendMessage,
      replyToThread,
      markThreadRead,
      unreadCount,
    ],
  );

  return <MarketplaceContext.Provider value={value}>{children}</MarketplaceContext.Provider>;
}

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (ctx === null) {
    throw new Error("useMarketplace must be used inside MarketplaceProvider");
  }
  return ctx;
}