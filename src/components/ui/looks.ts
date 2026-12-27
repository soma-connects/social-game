import type { CSSProperties } from 'react';
import { BookOpen, Bird, Bot, Crown, Dices, Ear, Flame, Lightbulb, LucideIcon, Map, Mic, Music, Rocket, Scale, ShoppingBag, Spade, SpellCheck, Swords, VenetianMask, WholeWord } from 'lucide-react';
import type { BriefingId } from '@/lib/miniGameBriefings';

/** The colours a game wears wherever it turns up: its stage, its rules card, its place in a list. */
export interface Look {
  /** Floods the surface behind it. */
  room: string;
  /** Its light: the main button, the numbers. Always bright enough for dark words on top. */
  glow: string;
  /** The second light. */
  also: string;
  icon: LucideIcon;
}

/** The games on the lobby's pads keep the colours they have there. */
export const LOOKS: Record<BriefingId, Look> = {
  voice_arena: { room: '#2a1f8f', glow: '#ffd166', also: '#7b6bff', icon: Mic },
  pitch_bird: { room: '#0f5a8c', glow: '#ffe08a', also: '#59d0ff', icon: Bird },
  solfege: { room: '#86104f', glow: '#ffa3cf', also: '#a45cff', icon: Music },
  spelling_bee: { room: '#7a4a00', glow: '#ffd55e', also: '#ff8a3d', icon: SpellCheck },
  truth_or_bluff: { room: '#0a5a5c', glow: '#8ff3dc', also: '#3d9bff', icon: VenetianMask },
  story_builder: { room: '#2b2a78', glow: '#ffcfa6', also: '#7f8cff', icon: BookOpen },
  debate: { room: '#6d1d3f', glow: '#ffc36b', also: '#4d7dff', icon: Scale },
  guess_the_voice: { room: '#4a1ba8', glow: '#d6bcff', also: '#ff7ac6', icon: Ear },
  trivia_showdown: { room: '#6d1a6b', glow: '#ffcf5c', also: '#ff7a3c', icon: Lightbulb },
  asteroid_defense: { room: '#0c3a63', glow: '#ff9d7a', also: '#4dc3ff', icon: Rocket },
  ai_master: { room: '#4a1ba8', glow: '#cdaeff', also: '#4de8ff', icon: Bot },
  truth_or_dare: { room: '#860f58', glow: '#ff9bcb', also: '#a45cff', icon: Flame },
  chess: { room: '#1a1435', glow: '#ffd166', also: '#b98a37', icon: Crown },
  ludo: { room: '#151238', glow: '#ffd166', also: '#1f9d6c', icon: Dices },
  whot: { room: '#2c0d1e', glow: '#ffd166', also: '#a81f45', icon: Spade },
  words: { room: '#0d2430', glow: '#ffd166', also: '#1c8f98', icon: WholeWord },
  team_battle: { room: '#8a1a30', glow: '#ffab8c', also: '#6a5cff', icon: Swords },
  board: { room: '#1a2280', glow: '#ffd166', also: '#8f6bff', icon: Map },
  shop: { room: '#0a4a6e', glow: '#ffd166', also: '#ff7ac6', icon: ShoppingBag },
};

export type Paint = Pick<Look, 'room' | 'glow' | 'also'>;

/** A look as the CSS variables every part of the kit reads. */
export const dress = ({ room, glow, also }: Paint) =>
  ({ '--room': room, '--glow': glow, '--also': also }) as CSSProperties;
