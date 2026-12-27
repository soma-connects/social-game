import Link from 'next/link';
import Doorway from '@/components/home/Doorway';
import ui from '@/components/ui/ui.module.css';
import { title } from '@/components/worlds/fonts';

export const metadata = { title: 'Not found | Voice Party' };

/** A wrong address looks like the rest of the app, with a way back in. */
export default function NotFound() {
  return (
    <Doorway title="There is nothing here" sub="The link may be old, or missing a letter.">
      <Link href="/" className={`${ui.go} ${title.className}`}>
        Go to Voice Party
      </Link>
    </Doorway>
  );
}
