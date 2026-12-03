import { Link, createFileRoute } from "@tanstack/react-router";
import { MessageCircle, Send } from "lucide-react";
import type { ReactElement, SyntheticEvent } from "react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMadPrice } from "@/lib/marketplace-data";
import { useMarketplace } from "@/lib/marketplace-store";

export const Route = createFileRoute("/messages")({
  head: () => ({
    meta: [
      { title: "Messages & Offers — JOTIA Marketplace" },
      {
        name: "description",
        content: "Chat with Moroccan buyers and sellers and negotiate deals directly on JOTIA.",
      },
      { property: "og:title", content: "Messages & Offers — JOTIA Marketplace" },
      {
        property: "og:description",
        content: "Chat with buyers and sellers and negotiate prices directly on JOTIA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MessagesPage,
});

function MessagesPage(): ReactElement {
  const { threads, replyToThread, markThreadRead } = useMarketplace();
  const [activeId, setActiveId] = useState<string | null>(threads[0]?.id ?? null);
  const [replyText, setReplyText] = useState("");

  const activeThread =
    threads.find((thread) => thread.id === activeId) ?? threads[0] ?? undefined;

  function handleSelectThread(threadId: string): void {
    setActiveId(threadId);
    markThreadRead(threadId);
  }

  function handleSendReply(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (activeThread === undefined || replyText.trim().length === 0) {
      return;
    }
    replyToThread(activeThread.id, replyText);
    setReplyText("");
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-semibold text-foreground sm:text-4xl">Messages</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Negotiate prices and arrange local meetups directly with sellers.
      </p>

      {threads.length === 0 ? (
        <div className="mt-8 rounded-md border border-border bg-card p-12 text-center">
          <MessageCircle className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-4 text-lg font-semibold text-foreground">No conversations yet</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Open any listing to ask a question or send a price offer.
          </p>
          <Button asChild className="mt-6">
            <Link to="/">Browse listings</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Thread list */}
          <div className="flex flex-col gap-2 lg:col-span-4">
            {threads.map((thread) => {
              const selected = activeThread?.id === thread.id;
              const lastMessage = thread.messages.at(-1);
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => {
                    handleSelectThread(thread.id);
                  }}
                  className={
                    selected
                      ? "flex items-start gap-3 rounded-md border border-primary bg-card p-3 text-left"
                      : "flex items-start gap-3 rounded-md border border-border bg-card p-3 text-left hover:bg-secondary/60"
                  }
                >
                  <img
                    src={thread.itemImage}
                    alt={thread.itemTitle}
                    className="size-12 shrink-0 rounded-sm object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {thread.sellerName}
                      </span>
                      {thread.unread && <Badge variant="olive">New</Badge>}
                    </div>
                    <p className="truncate text-xs font-medium text-primary">
                      {thread.itemTitle}
                    </p>
                    {lastMessage !== undefined && (
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {lastMessage.text}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active conversation */}
          {activeThread !== undefined && (
            <div className="flex flex-col overflow-hidden rounded-md border border-border bg-card lg:col-span-8">
              <div className="flex items-center justify-between gap-4 border-b border-border bg-sand/40 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {activeThread.sellerName} · {activeThread.city}
                  </p>
                  <Link
                    to="/item/$id"
                    params={{ id: activeThread.itemId }}
                    className="block truncate text-xs text-primary hover:underline"
                  >
                    {activeThread.itemTitle} ({formatMadPrice(activeThread.itemPriceMad)})
                  </Link>
                </div>
              </div>

              <div className="flex flex-1 flex-col gap-3 p-5">
                {activeThread.messages.map((message) => (
                  <div
                    key={message.id}
                    className={
                      message.sender === "me"
                        ? "ml-auto max-w-md rounded-md bg-primary px-4 py-2.5 text-sm text-primary-foreground"
                        : "mr-auto max-w-md rounded-md bg-secondary px-4 py-2.5 text-sm text-secondary-foreground"
                    }
                  >
                    {message.offerPriceMad !== undefined && (
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-90">
                        Offer: {formatMadPrice(message.offerPriceMad)}
                      </p>
                    )}
                    <p>{message.text}</p>
                    <p className="mt-1 text-[11px] opacity-75">{message.sentLabel}</p>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleSendReply}
                className="flex items-center gap-2 border-t border-border p-4"
              >
                <Input
                  value={replyText}
                  onChange={(event) => {
                    setReplyText(event.target.value);
                  }}
                  placeholder="Write a message or counter-offer..."
                  aria-label="Reply message"
                />
                <Button type="submit">
                  <Send className="size-4" />
                  <span>Send</span>
                </Button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}