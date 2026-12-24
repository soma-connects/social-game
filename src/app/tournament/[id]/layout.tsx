import type { Metadata } from 'next';
import { tournamentPreview } from '@/lib/sharePreview';

export function generateMetadata({ params }: { params: { id: string } }): Metadata {
  return tournamentPreview(params.id);
}

export default function OneTournamentLayout({ children }: { children: React.ReactNode }) {
  return children;
}
