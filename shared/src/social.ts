import { z } from './zod';
import { uuidSchema } from './common';

// Friends and blocks (design §8, product "Chat & social"). Strict schemas: unknown fields refused.
// Ids are lower-cased so the "sorted pair" comparison (low < high) is the same in JS and PostgreSQL.

const userIdSchema = uuidSchema.transform((value) => value.toLowerCase());

// Body of POST /api/friends/requests and POST /api/blocks.
export const targetUserBodySchema = z.strictObject({ userId: userIdSchema });
export type TargetUserInput = z.infer<typeof targetUserBodySchema>;

// Route parameter `/api/friends/:userId`.
export const userIdParamsSchema = z.strictObject({ userId: userIdSchema });

// The little user card shown in every list.
export interface SocialUserDto {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export interface FriendDto {
  user: SocialUserDto;
  online: boolean;
  since: string; // ISO date the request was accepted
}
export interface FriendRequestDto {
  user: SocialUserDto;
  createdAt: string;
}
// GET /api/friends: everything the /friends page needs (online statuses included).
export interface FriendsListDto {
  friends: FriendDto[];
  incoming: FriendRequestDto[];
  outgoing: FriendRequestDto[];
}

export const RELATION_STATUSES = [
  'SELF',
  'NONE',
  'FRIENDS',
  'REQUEST_SENT',
  'REQUEST_RECEIVED',
  'BLOCKED', // I blocked them. (If THEY blocked me the answer is NONE: blocking is silent.)
] as const;
export type RelationStatus = (typeof RELATION_STATUSES)[number];

// GET /api/friends/relation/:userId
export interface RelationDto {
  status: RelationStatus;
  online?: boolean; // only when FRIENDS
}

// GET /api/friends/of/:username (only for that user and their friends)
export interface FriendsOfDto {
  friends: SocialUserDto[];
}

// GET /api/blocks
export interface BlockedDto {
  blocks: { user: SocialUserDto; since: string }[];
}
