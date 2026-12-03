import { api } from './http';
import { loggedInUser } from './factories';
import { makeListing } from './listings';

// Helpers for the chat tests: a seller, a buyer, a listing and a conversation started through the API.
type User = Awaited<ReturnType<typeof loggedInUser>>;

export const startConversation = (cookie: string | undefined, listingId: unknown) =>
  api(cookie).post('/api/conversations').send({ listingId });

export const say = (cookie: string | undefined, conversationId: string, body: unknown) =>
  api(cookie).post(`/api/conversations/${conversationId}/messages`).send({ body });

export async function chatPair(listing: Parameters<typeof makeListing>[1] = {}) {
  const seller = await loggedInUser();
  const buyer = await loggedInUser();
  const stranger = await loggedInUser();
  const item = await makeListing(seller.user.id, listing);
  const res = await startConversation(buyer.cookie, item.id);
  if (res.status !== 201) throw new Error(`could not start a conversation: ${res.status}`);
  return { seller, buyer, stranger, listing: item, conversationId: res.body.id as string };
}

export type { User };
