import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ChevronDown,
  Heart,
  MapPin,
  Menu,
  MessageCircle,
  Plus,
  Search,
  User,
} from "lucide-react";
import type { ReactElement, SyntheticEvent } from "react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { CategoryId } from "@/lib/marketplace-data";
import { CATEGORIES, MOROCCAN_CITIES } from "@/lib/marketplace-data";
import { useMarketplace } from "@/lib/marketplace-store";

export function Navbar(): ReactElement {
  const {
    searchQuery,
    setSearchQuery,
    selectedCity,
    setSelectedCity,
    setSelectedCategory,
    favoriteIds,
    unreadCount,
  } = useMarketplace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  function handleSearchSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pathname !== "/") {
      void navigate({ to: "/" });
    }
  }

  function handleSelectCategory(categoryId: CategoryId | "all"): void {
    setSelectedCategory(categoryId);
    setMobileMenuOpen(false);
    if (pathname !== "/") {
      void navigate({ to: "/" });
    }
  }

  function handleSelectCity(city: string): void {
    setSelectedCity(city);
    if (pathname !== "/") {
      void navigate({ to: "/" });
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-xs">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand Logo */}
          <Link
            to="/"
            onClick={() => {
              setSelectedCategory("all");
            }}
            className="flex shrink-0 items-baseline gap-2"
          >
            <span className="font-display text-2xl font-bold tracking-tight text-primary">
              JOTIA
            </span>
            <span className="font-arabic hidden text-sm font-medium text-muted-foreground sm:inline">
              جوطية
            </span>
          </Link>

          {/* Desktop Search + Location Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden max-w-xl flex-1 items-center rounded-md border border-input bg-card focus-within:border-primary focus-within:ring-1 focus-within:ring-primary md:flex"
          >
            <div className="relative flex flex-1 items-center">
              <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                }}
                placeholder="What are you looking for today?"
                aria-label="Search Jotia marketplace"
                className="h-10 border-0 bg-transparent pl-9 pr-3 shadow-none focus-visible:ring-0"
              />
            </div>

            <div className="h-5 w-px bg-border" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 px-3 text-sm font-medium text-foreground transition-colors hover:text-primary"
                >
                  <MapPin className="size-4 text-primary" />
                  <span>{selectedCity}</span>
                  <ChevronDown className="size-3.5 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {MOROCCAN_CITIES.map((city) => (
                  <DropdownMenuItem
                    key={city}
                    onClick={() => {
                      handleSelectCity(city);
                    }}
                    className={selectedCity === city ? "bg-secondary font-medium" : ""}
                  >
                    {city}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </form>

          {/* Desktop Navigation Actions */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1 text-sm font-medium">
                  <span>Categories</span>
                  <ChevronDown className="size-3.5 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  onClick={() => {
                    handleSelectCategory("all");
                  }}
                >
                  All Categories
                </DropdownMenuItem>
                {CATEGORIES.map((category) => (
                  <DropdownMenuItem
                    key={category.id}
                    onClick={() => {
                      handleSelectCategory(category.id);
                    }}
                  >
                    {category.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Link
              to="/favorites"
              aria-label="Favorites"
              className="relative inline-flex size-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-secondary hover:text-primary"
            >
              <Heart className="size-4.5" />
              {favoriteIds.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                  {favoriteIds.length}
                </span>
              )}
            </Link>

            <Link
              to="/messages"
              aria-label="Messages"
              className="relative inline-flex size-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-secondary hover:text-primary"
            >
              <MessageCircle className="size-4.5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-olive px-1 text-[10px] font-semibold text-olive-foreground">
                  {unreadCount}
                </span>
              )}
            </Link>

            <Link
              to="/account"
              aria-label="Account"
              className="inline-flex size-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-secondary hover:text-primary"
            >
              <User className="size-4.5" />
            </Link>

            <Button asChild variant="destructive" className="ml-2">
              <Link to="/sell">
                <Plus className="size-4" />
                <span>Sell an item</span>
              </Link>
            </Button>
          </nav>

          {/* Mobile Right Controls */}
          <div className="flex items-center gap-2 lg:hidden">
            <Button asChild variant="destructive" size="sm">
              <Link to="/sell">
                <Plus className="size-4" />
                <span>Sell</span>
              </Link>
            </Button>

            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Open menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-80 bg-background">
                <SheetHeader>
                  <SheetTitle className="flex items-baseline gap-2 font-display text-xl text-primary">
                    <span>JOTIA</span>
                    <span className="font-arabic text-sm font-normal text-muted-foreground">
                      جوطية
                    </span>
                  </SheetTitle>
                </SheetHeader>

                <div className="mt-6 flex flex-col gap-5">
                  <div className="flex flex-col gap-1">
                    <Link
                      to="/favorites"
                      onClick={() => {
                        setMobileMenuOpen(false);
                      }}
                      className="flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
                    >
                      <span className="flex items-center gap-2.5">
                        <Heart className="size-4 text-primary" />
                        Favorites
                      </span>
                      <span className="text-xs text-muted-foreground">{favoriteIds.length}</span>
                    </Link>
                    <Link
                      to="/messages"
                      onClick={() => {
                        setMobileMenuOpen(false);
                      }}
                      className="flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
                    >
                      <span className="flex items-center gap-2.5">
                        <MessageCircle className="size-4 text-olive" />
                        Messages
                      </span>
                      {unreadCount > 0 && (
                        <span className="rounded-full bg-olive px-2 py-0.5 text-xs text-olive-foreground">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                    <Link
                      to="/account"
                      onClick={() => {
                        setMobileMenuOpen(false);
                      }}
                      className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
                    >
                      <User className="size-4 text-foreground" />
                      My Account
                    </Link>
                  </div>

                  <div className="border-t border-border pt-4">
                    <p className="mb-2 px-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Categories
                    </p>
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCategory("all");
                        }}
                        className="rounded-md px-3 py-2 text-left text-sm hover:bg-secondary"
                      >
                        All Categories
                      </button>
                      {CATEGORIES.map((category) => (
                        <button
                          key={category.id}
                          type="button"
                          onClick={() => {
                            handleSelectCategory(category.id);
                          }}
                          className="rounded-md px-3 py-2 text-left text-sm hover:bg-secondary"
                        >
                          {category.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* Mobile Search-First Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="flex items-center gap-2 pb-3 md:hidden"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
              }}
              placeholder="What are you looking for today?"
              aria-label="Search Jotia marketplace"
              className="h-10 bg-card pl-9 text-sm"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-10 shrink-0 gap-1 px-2.5">
                <MapPin className="size-3.5 text-primary" />
                <span className="max-w-20 truncate text-xs">{selectedCity}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {MOROCCAN_CITIES.map((city) => (
                <DropdownMenuItem
                  key={city}
                  onClick={() => {
                    handleSelectCity(city);
                  }}
                >
                  {city}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </form>
      </div>
    </header>
  );
}