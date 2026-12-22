import type { Metadata } from 'next';
import { roomPreview } from '@/lib/sharePreview';

// The page itself runs in the browser, and only a server file can set the
// preview that WhatsApp reads. That is all this layout is for.
export function generateMetadata({ params }: { params: { roomId: string } }): Metadata {
  return roomPreview(params.roomId);
}

export default function RoomLayout({ children }: { children: React.ReactNode }) {
  return children;
}
