-- Rules Prisma's schema language cannot express, written in SQL (design §5, "data-protection rules").
-- The database refuses bad data even if a bug in the code lets it through.

-- Listings: whole MAD between 0 and 10 000 000.
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_price_range" CHECK ("price" >= 0 AND "price" <= 10000000);

-- Ratings: 1 to 5 stars.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_stars_range" CHECK ("stars" BETWEEN 1 AND 5);

-- A report targets exactly one thing: a listing OR a user.
ALTER TABLE "Report" ADD CONSTRAINT "Report_exactly_one_target"
  CHECK (num_nonnulls("listingId", "targetUserId") = 1);

-- Nobody can block themselves.
ALTER TABLE "Block" ADD CONSTRAINT "Block_not_self" CHECK ("blockerId" <> "blockedId");

-- Friendships are stored as a sorted pair (also forbids a friendship with yourself),
-- and the requester is one of the two users.
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_sorted_pair" CHECK ("userLowId" < "userHighId");
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_requester_in_pair"
  CHECK ("requesterId" IN ("userLowId", "userHighId"));

-- Usernames are stored in lowercase.
ALTER TABLE "User" ADD CONSTRAINT "User_username_lowercase" CHECK ("username" = lower("username"));

-- Account type consistency (unless the account was anonymized):
-- email accounts have an email + password and no 42 id; 42 accounts have a 42 id and no email/password.
ALTER TABLE "User" ADD CONSTRAINT "User_account_type" CHECK (
  "deletedAt" IS NOT NULL
  OR ("authProvider" = 'EMAIL' AND "email" IS NOT NULL AND "passwordHash" IS NOT NULL AND "fortyTwoId" IS NULL)
  OR ("authProvider" = 'FORTY_TWO' AND "fortyTwoId" IS NOT NULL AND "email" IS NULL AND "passwordHash" IS NULL)
);

-- Search: trigram index so ILIKE '%text%' stays fast, only on listings people can see
-- (a "partial" index: removed and sold listings are not indexed).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Listing_searchText_trgm_idx" ON "Listing" USING GIN ("searchText" gin_trgm_ops)
  WHERE "status" IN ('AVAILABLE', 'RESERVED');
