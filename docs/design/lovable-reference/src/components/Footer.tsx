import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";

export function Footer(): ReactElement {
  return (
    <footer className="border-t border-border bg-sand/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl font-bold text-primary">JOTIA</span>
            <span className="font-arabic text-sm text-muted-foreground">جوطية</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Your favorite marketplace, with the soul of a Moroccan souk.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link to="/" className="text-muted-foreground transition-colors hover:text-foreground">
            Explore
          </Link>
          <Link to="/sell" className="text-muted-foreground transition-colors hover:text-foreground">
            Sell an item
          </Link>
          <Link
            to="/favorites"
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            Favorites
          </Link>
          <Link
            to="/messages"
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            Messages
          </Link>
          <Link
            to="/account"
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            Account
          </Link>
        </nav>
      </div>
    </footer>
  );
}