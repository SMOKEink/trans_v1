import type { Language, Role } from '@jotia/shared';

// The demo accounts (design 03 A5 "Demo dataset"). One shared password, printed by `make demo`.
// It is NOT a secret: it only exists in a throw-away demo database. Never use it anywhere real.
// (Usernames cannot contain admin / moderator / jotia / support / staff: the signup rules refuse
// them, so the staff accounts have ordinary first names and get their role from a super admin.)
export const DEMO_PASSWORD = 'demo-jotia-2026!';

export interface DemoAccount {
  username: string;
  role: Role;
  language: Language;
  bio: string;
  avatar: boolean; // false = keeps the default avatar (shows that case too)
  note: string; // what to show with this account (README + defense kit)
}

export const ACCOUNTS: DemoAccount[] = [
  {
    username: 'karim',
    role: 'USER',
    language: 'FR',
    bio: "Passionné de high-tech à Casablanca. Je vends ce que je n'utilise plus : objets propres et testés.",
    avatar: true,
    note: 'Seller (Casablanca): phones, console, TV. Sales with ratings, unread chats, a pending friend request.',
  },
  {
    username: 'salma',
    role: 'USER',
    language: 'AR',
    bio: 'أبحث دائما عن صفقات جيدة في الرباط. أفضل التسليم باليد في مكان عام.',
    avatar: true,
    note: 'Buyer (Rabat, Arabic interface / RTL): favorites, chats, a purchase to rate, price-drop notifications.',
  },
  {
    username: 'youssef',
    role: 'USER',
    language: 'EN',
    bio: 'Marrakech-based. I fix and resell laptops and gadgets. Fast replies, fair prices.',
    avatar: true,
    note: 'Power seller (English): many listings, a PDF in a chat, a reserved listing, an open report against one listing.',
  },
  {
    username: 'imane',
    role: 'USER',
    language: 'FR',
    bio: 'Maman de deux enfants à Tanger : vêtements, meubles et affaires de bébé en bon état.',
    avatar: true,
    note: 'Seller (Tanger): furniture, kids, clothes. One listing removed by a moderator (read-only chat), blocks omar.',
  },
  {
    username: 'omar',
    role: 'USER',
    language: 'AR',
    bio: 'من فاس. أبيع الكتب والأدوات والسيارات المستعملة بحالة جيدة.',
    avatar: false,
    note: 'Seller (Fes, default avatar): vehicles, tools, books. Is reported by imane (open report on a user).',
  },
  {
    username: 'nadia',
    role: 'MODERATOR',
    language: 'FR',
    bio: 'Équipe de modération.',
    avatar: true,
    note: 'MODERATOR: report queue (2 open), removes listings, bans users. Cannot touch roles.',
  },
  {
    username: 'hamza',
    role: 'ADMIN',
    language: 'EN',
    bio: 'Team administrator.',
    avatar: true,
    note: 'ADMIN: users list, ban/unban, edit, roles, audit log (ROLE_CHANGED, USER_BANNED, LISTING_REMOVED…).',
  },
  {
    username: 'rachid_promo',
    role: 'USER',
    language: 'FR',
    bio: 'Gagnez de l’argent facilement !!!',
    avatar: false,
    note: 'BANNED account (shows the "account banned" login message with the reason).',
  },
  {
    username: 'ex_client',
    role: 'USER',
    language: 'FR',
    bio: 'Je débarrasse mon appartement.',
    avatar: false,
    note: 'DELETED (anonymized) account: appears as "Deleted user" in a chat and in a rating. Cannot log in.',
  },
];

export const accountsToShow = () => ACCOUNTS.filter((a) => a.username !== 'ex_client');
