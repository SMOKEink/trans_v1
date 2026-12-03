import { describe, expect, it } from "vitest";

import {
  INITIAL_LISTINGS,
  filterListings,
  formatMadPrice,
  validateNewListingInput,
} from "@/lib/marketplace-data";

describe("JOTIA marketplace rules", () => {
  it("formats Moroccan Dirham prices with space thousands separators", () => {
    expect(formatMadPrice(2800)).toBe("2 800 DH");
    expect(formatMadPrice(16_500)).toBe("16 500 DH");
    expect(formatMadPrice(260)).toBe("260 DH");
  });

  it("filters listings by Moroccan city, category, condition, and search query", () => {
    const marrakechVintage = filterListings(INITIAL_LISTINGS, {
      query: "rug",
      city: "Marrakech",
      category: "furniture",
      condition: "Vintage",
    });
    expect(marrakechVintage).toHaveLength(1);
    expect(marrakechVintage[0]?.id).toBe("j-101");

    const allCasablanca = filterListings(INITIAL_LISTINGS, {
      query: "",
      city: "Casablanca",
      category: "all",
      condition: "all",
    });
    expect(allCasablanca.every((item) => item.city === "Casablanca")).toBe(true);
    expect(allCasablanca.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects invalid new listing inputs and accepts valid Moroccan listings", () => {
    expect(
      validateNewListingInput({
        title: "ab",
        priceText: "500",
        city: "Casablanca",
        description: "Clean vintage brass tray from Fès.",
      }),
    ).not.toBeNull();

    expect(
      validateNewListingInput({
        title: "Brass Tea Tray",
        priceText: "-50",
        city: "Casablanca",
        description: "Clean vintage brass tray from Fès.",
      }),
    ).not.toBeNull();

    expect(
      validateNewListingInput({
        title: "Brass Tea Tray",
        priceText: "450",
        city: "All Morocco",
        description: "Clean vintage brass tray from Fès.",
      }),
    ).not.toBeNull();

    expect(
      validateNewListingInput({
        title: "Brass Tea Tray",
        priceText: "450",
        city: "Marrakech",
        description: "Hand-engraved brass tea tray in great condition.",
      }),
    ).toBeNull();
  });
});