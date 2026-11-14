/** "New player" inline form: name, emoji avatar, colour. */
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { PROFILE_COLORS } from '../../../profile/store';

/** A small, calm set: instruments, a few animals, a little nature. */
export const AVATAR_EMOJIS = ['🎹', '🎸', '🎷', '🎺', '🎻', '🥁', '🎵', '🎧', '🦊', '🐻', '🦉', '🐱', '🐧', '🌻', '🌙', '🌊'];

const COLOR_NAMES: Record<string, string> = {
  '#4f7cff': 'Blue',
  '#ff7a59': 'Coral',
  '#2bb673': 'Green',
  '#b45cff': 'Violet',
  '#ffb020': 'Amber',
  '#e8467c': 'Rose',
  '#14a3b8': 'Teal',
};

/** Inline style carrying a profile colour as a CSS variable (the CSS mixes it with theme tokens). */
export function colorVar(color: string): CSSProperties {
  return { '--pf-color': color } as CSSProperties;
}

export function colorName(color: string, index: number): string {
  return COLOR_NAMES[color.toLowerCase()] ?? `Colour ${index + 1}`;
}

export interface NewPlayerFormProps {
  /** Index used to suggest a different emoji / colour for each new player. */
  suggestIndex: number;
  /** Throws with a friendly message on invalid input. */
  onCreate(name: string, avatar: string, color: string): void;
  onCancel?: () => void;
  autoFocus?: boolean;
}

export function NewPlayerForm({ suggestIndex, onCreate, onCancel, autoFocus = true }: NewPlayerFormProps): JSX.Element {
  const id = useId();
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATAR_EMOJIS[suggestIndex % AVATAR_EMOJIS.length]);
  const [color, setColor] = useState(PROFILE_COLORS[suggestIndex % PROFILE_COLORS.length]);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() === '') {
      setError('What should we call you? Type a name first.');
      nameRef.current?.focus();
      return;
    }
    try {
      onCreate(name, avatar, color);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong — please try again.');
    }
  };

  return (
    <form className="pf-form" onSubmit={submit} aria-labelledby={`${id}-title`} noValidate>
      <h2 id={`${id}-title`} className="pf-form-title">New player</h2>

      <div className="pf-form-preview" aria-hidden="true">
        <span className="pf-avatar pf-avatar-lg" style={colorVar(color)}>{avatar}</span>
        <span className="pf-form-preview-name">{name.trim() || 'Your name'}</span>
      </div>

      <div className="field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          ref={nameRef}
          id={`${id}-name`}
          className="input pf-name-input"
          value={name}
          maxLength={24}
          autoComplete="off"
          placeholder="e.g. Alex"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={e => { setName(e.target.value); if (error) setError(null); }}
        />
      </div>

      <fieldset className="pf-fieldset">
        <legend>Pick an avatar</legend>
        <div className="pf-emoji-grid">
          {AVATAR_EMOJIS.map(emoji => (
            <label key={emoji} className="pf-emoji">
              <input
                type="radio"
                name={`${id}-avatar`}
                value={emoji}
                checked={avatar === emoji}
                onChange={() => setAvatar(emoji)}
                aria-label={`Avatar ${emoji}`}
              />
              <span aria-hidden="true">{emoji}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="pf-fieldset">
        <legend>And a colour</legend>
        <div className="pf-color-row">
          {PROFILE_COLORS.map((c, i) => (
            <label key={c} className="pf-swatch" style={colorVar(c)} title={colorName(c, i)}>
              <input
                type="radio"
                name={`${id}-color`}
                value={c}
                checked={color === c}
                onChange={() => setColor(c)}
                aria-label={colorName(c, i)}
              />
              <span aria-hidden="true" />
            </label>
          ))}
        </div>
      </fieldset>

      <p id={`${id}-err`} className="pf-error small" role="alert" aria-live="assertive">{error ?? ''}</p>

      <div className="row">
        <button type="submit" className="btn btn-primary">Create &amp; start</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
