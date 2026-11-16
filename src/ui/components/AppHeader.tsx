/**
 * Top bar: app name/logo (home), nav (Home, Jam, Path, Courses, Library, Settings), MIDI status pill (connected device
 * name, else "Computer keyboard" — which always works; the reason there's no piano (none plugged in, Web
 * MIDI unsupported or denied) is in the pill's tooltip), current profile avatar+name (click → profiles).
 * Responsive: collapses nav into icons on narrow screens; at ≤400px the gaps and paddings shrink so all six
 * icons fit a 375px phone. Sub-screens highlight their section (a lesson, Check or Recap highlights Courses)
 * through NAV_OF. Jam (a chord progression × pattern × key) is second because it is the everyday practice spot.
 */
import type { ReactNode } from 'react';
import { useApp } from '../AppContext';
import type { Screen } from '../services';
import './components.css';

type NavName = 'home' | 'jam' | 'path' | 'courses' | 'library' | 'settings';

/** Which nav item is current on each screen (screens not listed, such as practice, highlight nothing). */
const NAV_OF: Partial<Record<Screen['name'], NavName>> = {
  home: 'home', jam: 'jam', path: 'path', courses: 'courses', course: 'courses', lesson: 'courses', check: 'courses', recap: 'courses',
  library: 'library', settings: 'settings',
};

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

const NAV: { name: NavName; label: string; icon: JSX.Element }[] = [
  { name: 'home', label: 'Home', icon: svg(<><path d="M4 11.5 12 5l8 6.5" /><path d="M6.5 10v9h11v-9" /></>) },
  { name: 'jam', label: 'Jam', icon: svg(<><path d="M9 18V6l10-2v12" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="16" r="2" /></>) },
  { name: 'path', label: 'Path', icon: svg(<><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" /></>) },
  { name: 'courses', label: 'Courses', icon: svg(<><path d="M3 5.5C5.5 4.5 8.5 4.5 12 6.5v13c-3.5-2-6.5-2-9-1z" /><path d="M21 5.5c-2.5-1-5.5-1-9 1v13c3.5-2 6.5-2 9-1z" /></>) },
  { name: 'library', label: 'Library', icon: svg(<><path d="M5 4.5h3v15H5z" /><path d="M10 4.5h3v15h-3z" /><path d="m15.5 5.2 2.9-.8 3.6 14.3-2.9.8z" /></>) },
  { name: 'settings', label: 'Settings', icon: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>) },
];

function LogoMark(): JSX.Element {
  // Three little keys, the middle one lit.
  return (
    <svg className="hd-logo-mark" viewBox="0 0 28 22" width="28" height="22" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="8" height="20" rx="2" className="hd-k" />
      <rect x="10" y="1" width="8" height="20" rx="2" className="hd-k hd-k-lit" />
      <rect x="19" y="1" width="8" height="20" rx="2" className="hd-k" />
      <rect x="7" y="1" width="5" height="12" rx="1.5" className="hd-kb" />
      <rect x="16" y="1" width="5" height="12" rx="1.5" className="hd-kb" />
    </svg>
  );
}

export function AppHeader(): JSX.Element {
  const { profile, navigate, screen, midiStatus } = useApp();

  const selectedId = profile?.settings.midiInputId;
  const device = midiStatus.inputs.find(i => i.id === selectedId) ?? midiStatus.inputs[0] ?? null;
  const pillText = device ? device.name : 'Computer keyboard';
  const pillTitle = device
    ? `${device.name} is connected — play away. Click for MIDI settings.`
    : midiStatus.pending
      ? 'Waiting for permission to use MIDI — choose Allow in the browser prompt. The computer keyboard always works.'
      : midiStatus.ok
      ? 'No piano found yet — plug it in over USB and it will wake up. The computer keyboard always works (A W S E D…). Click for settings.'
      : `${midiStatus.error ?? 'Web MIDI is not available in this browser.'} The computer keyboard always works (A W S E D…). Click for settings.`;

  const go = (s: Screen) => () => navigate(s);

  return (
    <header className="hd">
      <div className="hd-inner">
        <button type="button" className="hd-logo" onClick={go({ name: 'home' })} aria-label="Piano Tutor — home">
          <LogoMark />
          <span className="hd-logo-text">Piano Tutor</span>
        </button>

        <nav className="hd-nav" aria-label="Main">
          {NAV.map(item => {
            const current = NAV_OF[screen.name] === item.name;
            return (
              <button
                key={item.name}
                type="button"
                className={`hd-nav-btn${current ? ' is-current' : ''}`}
                aria-current={current ? 'page' : undefined}
                onClick={go({ name: item.name })}
                title={item.label}
              >
                {item.icon}
                <span className="hd-nav-label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hd-right">
          <button
            type="button"
            className={`hd-pill${device ? ' is-connected' : ''}`}
            onClick={go({ name: 'settings' })}
            title={pillTitle}
            aria-label={`Input: ${pillText}. Open MIDI settings`}
          >
            <span className="hd-dot" aria-hidden="true" />
            <span className="hd-pill-text">{pillText}</span>
          </button>

          {profile && (
            <button
              type="button"
              className="hd-profile"
              onClick={go({ name: 'profiles' })}
              title="Switch profile"
              aria-label={`${profile.name} — switch profile`}
            >
              <span className="hd-avatar" style={{ ['--hd-avatar' as string]: profile.color }} aria-hidden="true">
                {profile.avatar}
              </span>
              <span className="hd-profile-name">{profile.name}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
