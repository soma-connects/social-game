import type { Metadata } from 'next';
import { watchPreview } from '@/lib/sharePreview';

export function generateMetadata({ params }: { params: { roomId: string } }): Metadata {
  return { title: 'Watch live | Voice Party', ...watchPreview(params.roomId) };
}

export default function WatchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
