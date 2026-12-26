import { Figtree, Unbounded } from 'next/font/google';

/** The arcade's two typefaces: one for reading, one for shouting. */
export const words = Figtree({ subsets: ['latin'] });
export const title = Unbounded({ subsets: ['latin'], weight: '800' });
