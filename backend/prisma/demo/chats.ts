// The demo conversations. 'b' = the buyer writes, 's' = the seller writes.
// `attach` adds a file sent by that side right after the line: a photo or a PDF.
// `unread: 'b' | 's'` = that person has NOT opened the conversation yet (unread badge, notification).

export interface ChatLine {
  from: 'b' | 's';
  text: string;
  attach?: { kind: 'photo' | 'pdf'; name: string };
}

export interface ChatScript {
  id: string;
  listing: string; // listing slug
  buyer: string;
  unread?: 'b' | 's';
  lines: ChatLine[];
}

const b = (text: string, attach?: ChatLine['attach']): ChatLine => ({ from: 'b', text, attach });
const s = (text: string, attach?: ChatLine['attach']): ChatLine => ({ from: 's', text, attach });

// ---------- scene "first chats" (about the oldest listings) ----------
export const FIRST_CHATS: ChatScript[] = [
  {
    id: 'iphone',
    listing: 'iphone13',
    buyer: 'salma',
    lines: [
      b("Salam, l'iPhone 13 est toujours disponible ?"),
      s('Salam, oui il est disponible. La batterie est à 91 %.'),
      b('Parfait. Vous pouvez descendre à 3900 DH ?'),
      s('Je peux faire 4000 DH, dernier prix. Voici la boîte et les accessoires.', {
        kind: 'photo',
        name: 'iphone-boite.jpg',
      }),
      b("D'accord. Je suis à Rabat, on peut se voir à la gare de Casa Voyageurs ?"),
      s('Avec plaisir, samedi à 15 h ?'),
      b('Samedi parfait, إن شاء الله. Merci !'),
    ],
  },
  {
    id: 'ps5',
    listing: 'ps5',
    buyer: 'imane',
    lines: [
      b('Bonjour, la PS5 a-t-elle déjà été ouverte pour réparation ?'),
      s('Non, jamais. Elle est comme au premier jour, avec les deux manettes.'),
      b('Je la prends au prix affiché. Je passe demain après-midi.'),
      s('Très bien, je vous attends. Appelez-moi en arrivant.'),
    ],
  },
  {
    id: 's21',
    listing: 'galaxys21',
    buyer: 'ex_client',
    lines: [
      b('مرحبا، هل الهاتف ما زال متوفرا؟'),
      s('مرحبا، نعم متوفر. الشاشة سليمة والبطارية جيدة.'),
      b('ممتاز، سأمر عليك في المحمدية غدا.'),
      s('تمام، في انتظارك.'),
    ],
  },
  {
    id: 'table',
    listing: 'tablebasse',
    buyer: 'salma',
    lines: [
      b('مرحبا، هل الطاولة ما زالت متوفرة؟'),
      s('مرحبا، نعم متوفرة والسعر ٢٥٠ درهم.'),
      b('هل يمكنك إرسال صورة أخرى؟', undefined),
      s('طبعا، هذه صورة من الجانب.', { kind: 'photo', name: 'table-cote.jpg' }),
      b("Je l'achète. Mon frère passera la chercher demain."),
    ],
  },
  {
    id: 'ps4',
    listing: 'ps4',
    buyer: 'salma',
    lines: [
      b('Hello, is the PS4 still for sale?'),
      s('Yes it is! It comes with one controller and a football game.'),
      b("Great, I'll take it. Can I pick it up in Rabat on Friday?"),
      s('Friday works. See you at 6 pm.'),
    ],
  },
  {
    id: 'gamingpc',
    listing: 'gamingpc',
    buyer: 'omar',
    lines: [
      b('Hi, does the PC come with Windows installed and activated?'),
      s('Yes, Windows 11 activated. I can send you the invoice and warranty papers.'),
      s('Here they are, the warranty is valid until next March.', {
        kind: 'pdf',
        name: 'invoice-and-warranty.pdf',
      }),
      b('Perfect. I would like to reserve it, I will come on Sunday with the cash.'),
      s("OK, I'll mark it as reserved for you."),
    ],
  },
];

// ---------- scene "second chats" ----------
export const SECOND_CHATS: ChatScript[] = [
  {
    id: 'frigo',
    listing: 'frigo',
    buyer: 'ex_client',
    lines: [
      b('Bonjour, vous livrez à Rabat ?'),
      s('Hello! Delivery is only possible around Marrakech and Agadir, sorry.'),
      b('Ah, tant pis. Merci quand même.'),
    ],
  },
  {
    id: 'caftan',
    listing: 'caftan',
    buyer: 'salma',
    lines: [
      b('Bonjour, le caftan est-il toujours disponible ? Quelle est la longueur ?'),
      s('Oui, il fait 140 cm de long. Taille M, convient à 1m65.'),
      b('Pouvez-vous le garder pour moi jusqu’à vendredi ?'),
      s('Bien sûr, je le réserve pour vous.'),
    ],
  },
  {
    id: 'lavelinge',
    listing: 'lavelinge',
    buyer: 'youssef',
    lines: [
      b('Hi! Does the washing machine have a drain filter included?'),
      s('Salam, oui il est inclus. Je peux vous la réserver ce week-end.'),
      b('Great, please do. I will call you on Saturday.'),
    ],
  },
  {
    id: 'puppy',
    listing: 'puppy',
    buyer: 'salma',
    lines: [
      b('Bonjour, le chiot est-il vacciné ? A-t-il un carnet de santé ?'),
      s('Oui, premiers vaccins faits. Je peux vous montrer le carnet.'),
      b('Merci, je réfléchis et je reviens vers vous.'),
    ],
  },
];

// ---------- scene "recent chats" (the last days: unread messages for the demo accounts) ----------
export const RECENT_CHATS: ChatScript[] = [
  {
    id: 'camera',
    listing: 'camera',
    buyer: 'karim',
    lines: [
      b('Salam, le Canon est-il toujours disponible ?'),
      s('مرحبا، نعم متوفر. يمكنك تجربته في فاس.'),
      b('Je passe à Fès la semaine prochaine, vous pouvez me le garder ?'),
      s('تمام، سأحجزه لك.'),
    ],
  },
  {
    id: 'tapis',
    listing: 'tapis',
    buyer: 'salma',
    unread: 'b',
    lines: [
      b('السلام عليكم، هل الزربية ما زالت متوفرة؟'),
      s('وعليكم السلام، نعم متوفرة. السعر ١٢٠٠ درهم.'),
      b('هل تقبل ١٠٠٠ درهم؟'),
      s('أقبل ١١٠٠ درهم كآخر سعر، والتوصيل إلى الرباط ممكن.'),
    ],
  },
  {
    id: 'macbook',
    listing: 'macbook',
    buyer: 'youssef',
    unread: 's',
    lines: [
      b('Hi karim, is the MacBook still available? How many battery cycles exactly?'),
      s('Salam youssef, il en a 120. Aucun défaut, je peux envoyer des photos.'),
      b('Nice. Could you do 9300 MAD if I come today?'),
    ],
  },
  {
    id: 'canape',
    listing: 'canape',
    buyer: 'karim',
    unread: 'b',
    lines: [
      b('Bonjour, le canapé est-il toujours disponible ?'),
      s('مرحبا، نعم متوفر. إذا أردت، أخفض السعر إلى ١٥٠٠ درهم.'),
    ],
  },
];
