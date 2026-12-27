import type { Metadata } from 'next';

/**
 * What WhatsApp and other apps show when somebody sends a link to the game.
 *
 * The picture's address has to be absolute, because the app fetching it is not
 * on our site. It names the public address rather than the current deployment:
 * preview deployments sit behind a login, and would show no picture.
 */
export const SITE_URL = 'https://social-game-bay.vercel.app';

const IMAGE = {
  url: `${SITE_URL}/share-card.jpg`,
  width: 1200,
  height: 630,
  alt: 'Voice Party: play with your voice',
};

function preview(title: string, description: string, path: string): Metadata {
  return {
    openGraph: { type: 'website', siteName: 'Voice Party', title, description, url: path, images: [IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [IMAGE.url] },
  };
}

export const homePreview = preview(
  'Voice Party: play with your voice',
  'Voice games, chess, Ludo, Whot and dares with your friends. No download, just open the link.',
  '/'
);

/**
 * The room code comes from the address, so anybody can put anything there.
 * Only something shaped like a code is repeated back in the title.
 */
export function roomPreview(roomId: string): Metadata {
  const code = roomId.toUpperCase();
  if (!/^[A-Z0-9-]{3,12}$/.test(code)) return homePreview;
  return preview(
    `Join my Voice Party room ${code}`,
    'Tap to play with your voice. No download, just open the link and enter your name.',
    `/game/${code}`
  );
}

export function watchPreview(roomId: string): Metadata {
  const code = roomId.toUpperCase();
  if (!/^[A-Z0-9-]{3,12}$/.test(code)) return homePreview;
  return preview('Watch our Voice Party game live', 'Tap to watch it as it happens. No sign-in and no download.', `/watch/${code}`);
}

export function tournamentPreview(id: string): Metadata {
  const code = id.toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return homePreview;
  return preview('Chess tournament on Voice Party', 'Tap to join or watch it live. Free to enter, no download.', `/tournament/${code}`);
}
