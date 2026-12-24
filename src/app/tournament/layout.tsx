import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Chess Tournament | Voice Party' };

export default function TournamentLayout({ children }: { children: React.ReactNode }) {
  return children;
}
