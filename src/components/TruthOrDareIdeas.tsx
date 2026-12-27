'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { roomStore } from '@/lib/roomStore';
import { TruthOrDareIdea, TruthOrDarePromptSource } from '@/lib/types';
import {
  StoredTruthOrDareIdea,
  TRUTH_OR_DARE_IDEAS_PER_TYPE,
  TRUTH_OR_DARE_IDEA_MAX_CHARS,
  addIdea,
} from '@/lib/truthOrDareIdeas';
import s from './setup/setup.module.css';
import ui from './ui/ui.module.css';

interface TruthOrDareIdeasProps {
  roomId: string;
  /** How many the whole room has written. Counts only — the rest is private until drawn. */
  counts: { truth: number; dare: number };
  /** Where the host said prompts come from. Ideas are kept either way, but only drawn if this allows it. */
  promptSource: TruthOrDarePromptSource;
}

const PLACEHOLDERS = {
  truth: 'Your worst haircut?',
  dare: 'Copy my laugh',
} as const;

/**
 * Where a player writes the room's own truths and dares, before the match.
 *
 * Nobody sees who wrote what, or what is coming: the pool lives in the room's
 * private state and an idea only becomes public when it is drawn. That is why
 * this fetches the player's own list from the server instead of reading it off
 * the room — the room has nothing to read.
 */
export default function TruthOrDareIdeas({ roomId, counts, promptSource }: TruthOrDareIdeasProps) {
  const [mine, setMine] = useState<TruthOrDareIdea[]>([]);
  const [type, setType] = useState<'truth' | 'dare'>('truth');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    roomStore.getMyTruthOrDareIdeas(roomId).then((ideas) => {
      if (!cancelled) setMine(ideas);
    });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const mineOf = (kind: 'truth' | 'dare') => mine.filter((i) => i.type === kind);
  const total = counts.truth + counts.dare;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    // The server's own rules, run here first, so a typo or a full list is
    // answered beside the box instead of as a banner across the whole page.
    const asStored: StoredTruthOrDareIdea[] = mine.map((i) => ({ ...i, authorId: 'me' }));
    const check = addIdea(asStored, 'me', type, text);
    if (check.status === 'refused') {
      setError(check.error);
      return;
    }

    setBusy(true);
    setError(null);
    const result = await roomStore.addTruthOrDareIdea(roomId, type, check.idea.text);
    setBusy(false);

    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.ideas) setMine(result.ideas);
    setText('');
  };

  const remove = async (id: string) => {
    setError(null);
    const result = await roomStore.removeTruthOrDareIdea(roomId, id);
    if (result.error) setError(result.error);
    else if (result.ideas) setMine(result.ideas);
  };

  return (
    <section className={s.ask}>
      <h3>Write your own</h3>
      <p>Nobody sees who wrote what, or what is coming. An idea only shows up when it gets drawn.</p>

      <form onSubmit={submit}>
        <div className={s.switch} role="group" aria-label="Truth or dare">
          {(['truth', 'dare'] as const).map((kind) => (
            <button key={kind} type="button" onClick={() => setType(kind)} aria-pressed={type === kind}>
              {kind === 'dare' ? 'Dare' : 'Truth'}
              <small>
                {mineOf(kind).length} of {TRUTH_OR_DARE_IDEAS_PER_TYPE}
              </small>
            </button>
          ))}
        </div>

        <div className={s.write}>
          <input
            type="text"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
            maxLength={TRUTH_OR_DARE_IDEA_MAX_CHARS}
            placeholder={PLACEHOLDERS[type]}
            aria-label={`Write a ${type}`}
            className={ui.field}
          />
          <button type="submit" disabled={busy || !text.trim()} className={ui.soft}>
            Add
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}

      {mine.length > 0 && (
        <ul className={s.mine}>
          {mine.map((idea) => (
            <li key={idea.id}>
              <span>
                <b>{idea.type === 'dare' ? 'Dare' : 'Truth'}:</b> {idea.text}
              </span>
              <button type="button" onClick={() => remove(idea.id)} aria-label={`Remove: ${idea.text}`} className={ui.round}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className={s.count}>
        {promptSource === 'library'
          ? 'The host has the built-in questions only, so these will not be drawn yet. They are kept if that changes.'
          : total === 0
          ? 'Nobody has written any yet.'
          : `The room has ${total} idea${total === 1 ? '' : 's'} so far: ${counts.truth} truth${counts.truth === 1 ? '' : 's'} and ${counts.dare} dare${
              counts.dare === 1 ? '' : 's'
            }.`}
      </p>
    </section>
  );
}
