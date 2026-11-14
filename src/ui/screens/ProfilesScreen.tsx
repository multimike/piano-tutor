/**
 * "Who's playing?" — pick, create, rename, export, import and delete local profiles.
 * Renders even when no profile is selected (first run shows a welcoming hero with the new-player form).
 *
 * Backups (export/import) include the profile's recordings (profile/backup.ts). The screen also shows a
 * gentle notice when saving isn't working (storage full / blocked) or unreadable saved data was found,
 * and on opening it tidies up recordings left behind by deleted profiles.
 */
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { Profile } from '../../core/types';
import { daysPlayedThisWeek } from '../../practice/coach';
import { exportProfileBackup, importProfileBackup } from '../../profile/backup';
import { useApp } from '../AppContext';
import { Modal } from '../components/common';
import { NewPlayerForm } from './profiles/NewPlayerForm';
import { ProfileCard } from './profiles/ProfileCard';
import { downloadTextFile, exportFileName, readFileText } from './profiles/profileFiles';
import './ProfilesScreen.css';

export function ProfilesScreen(): JSX.Element {
  const { services, profile: current, selectProfile, navigate, toast } = useApp();
  const { profiles, recordings } = services;
  const list = profiles.list();
  const firstRun = list.length === 0;

  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<Profile | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const newBtnRef = useRef<HTMLButtonElement>(null);
  const today = new Date();

  // Tidy up recordings of profiles that no longer exist (e.g. a delete whose clean-up failed). Only when
  // the profile list is trustworthy: saved for real, and not recovered from unreadable data.
  useEffect(() => {
    if (!profiles.persistent || profiles.recoveredFromCorruption) return;
    profiles.refresh();
    const ids = profiles.list().map(p => p.id);
    recordings.removeOrphans(ids).catch(() => undefined);
  }, [profiles, recordings]);

  const create = (name: string, avatar: string, color: string) => {
    const p = profiles.create(name, avatar, color); // throws a friendly message on a blank name
    selectProfile(p.id);
    navigate({ name: 'onboarding' });
  };

  const exportProfile = async (p: Profile) => {
    try {
      const backup = await exportProfileBackup(profiles, recordings, p.id);
      const ok = downloadTextFile(exportFileName(p.name), backup.json);
      if (!ok) toast('This browser could not save the file. Try Chrome, Edge or Firefox.', 'warn');
      else if (!backup.recordingsIncluded) {
        toast(`Saved a backup of ${p.name}. The recordings couldn't be read just now, so this file has progress only — try again in a moment to include them.`, 'warn');
      } else {
        const recs = backup.recordingCount === 0 ? '' : ` (with ${backup.recordingCount} recording${backup.recordingCount === 1 ? '' : 's'})`;
        toast(`Saved a backup of ${p.name}${recs} — keep the file somewhere safe.`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not export this profile.', 'warn');
    }
  };

  const downloadUnreadable = () => {
    const text = profiles.readCorruptBackup();
    if (text === null || !downloadTextFile('piano-tutor-unreadable-data.json', text)) {
      toast('This browser could not save the file. Try Chrome, Edge or Firefox.', 'warn');
    }
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    const { id, name } = toDelete;
    profiles.remove(id);
    recordings.removeAllForProfile(id).catch(() => {
      // The orphan sweep (on the next visit to this screen) removes them.
      toast(`${name}'s recordings could not all be removed — they'll be tidied up next time you open this screen.`, 'warn');
    });
    setToDelete(null);
    if (current?.id === id) selectProfile(null);
    toast(`${name} has been removed from this computer.`);
  };

  const onImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const { profile: p, recordingsRestored, recordingsSkipped } = await importProfileBackup(profiles, recordings, await readFileText(file));
      const recs = recordingsRestored > 0 ? ` and ${recordingsRestored} recording${recordingsRestored === 1 ? '' : 's'}` : '';
      toast(`${p.avatar} Welcome back, ${p.name}! Your profile${recs} ${recs ? 'are' : 'is'} imported.`, 'success');
      if (recordingsSkipped > 0) {
        toast(`${recordingsSkipped} recording${recordingsSkipped === 1 ? '' : 's'} in the file couldn't be restored — your progress is all there.`, 'warn');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That file could not be imported.', 'warn');
    } finally {
      input.value = ''; // allow picking the same file again
    }
  };

  const importButton = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="pf-file"
        aria-label="Import profile file"
        tabIndex={-1}
        onChange={e => { void onImportFile(e); }}
      />
      <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
        <span aria-hidden="true">📂</span> Import profile
      </button>
    </>
  );

  const storageNote = (
    <p className="pf-note small muted">
      Profiles are saved on this computer, in this browser. Exporting a profile (progress and recordings) is your backup — and the way to move it to another computer.
    </p>
  );

  // Saving trouble / unreadable data — calm, specific, with a way to keep a copy.
  const saving = !profiles.persistent ? (
    <div className="card pf-alert" role="status">
      <p className="pf-alert-title"><span aria-hidden="true">💾 </span>Your latest practice isn't being saved right now</p>
      <p className="small">
        {profiles.memoryOnlyMode
          ? "This browser isn't letting Piano Tutor keep anything (a private window or blocked site data can do this). You can keep playing — export your profile before you close the tab so nothing gets lost."
          : 'The browser storage on this computer is full or busy. You can keep playing — export your profile now so you have a copy, and we keep trying to save with every change.'}
      </p>
      {current && (
        <button type="button" className="btn btn-sm" onClick={() => { void exportProfile(current); }}>
          Export {current.name} now
        </button>
      )}
    </div>
  ) : null;
  const unreadable = profiles.recoveredFromCorruption ? (
    <div className="card pf-alert" role="status">
      <p className="pf-alert-title"><span aria-hidden="true">🧩 </span>Some saved data couldn't be read</p>
      <p className="small">
        We kept a copy of it, untouched, so nothing is thrown away. If a profile is missing, download the copy and keep it — it can help bring that profile back.
      </p>
      <button type="button" className="btn btn-sm" onClick={downloadUnreadable}>Download the copy</button>
    </div>
  ) : null;

  if (firstRun) {
    return (
      <section className="pf pf-first" aria-labelledby="pf-title">
        <div className="hero pf-hero">
          <div className="pf-hero-keys" aria-hidden="true"><i /><i className="lit" /><i /><i /><i className="lit" /><i /><i /></div>
          <h1 id="pf-title">Welcome to Piano Tutor</h1>
          <p className="pf-lead">
            Let's get you playing. Make a profile — in about a minute you'll be playing a chord loop with a band behind you.
          </p>
        </div>
        {saving}
        {unreadable}
        <div className="card pf-form-card">
          <NewPlayerForm suggestIndex={0} onCreate={create} />
        </div>
        <div className="pf-footer">
          <div className="row">
            <span className="small muted">Already have a profile file?</span>
            {importButton}
          </div>
          {storageNote}
        </div>
      </section>
    );
  }

  return (
    <section className="pf" aria-labelledby="pf-title">
      <header className="pf-head">
        <h1 id="pf-title">Who's playing?</h1>
        <p className="muted">Pick your profile to carry on where you left off.</p>
      </header>

      {saving}
      {unreadable}

      <ul className="pf-grid" aria-label="Profiles">
        {list.map(p => (
          <ProfileCard
            key={p.id}
            profile={p}
            daysThisWeek={daysPlayedThisWeek(p, today)}
            isCurrent={current?.id === p.id}
            onSelect={() => selectProfile(p.id)}
            onRename={name => { profiles.rename(p.id, name); }}
            onExport={() => { void exportProfile(p); }}
            onDelete={() => setToDelete(p)}
          />
        ))}
        {!creating && (
          <li className="pf-new-slot">
            <button ref={newBtnRef} type="button" className="pf-new" onClick={() => setCreating(true)}>
              <span className="pf-new-plus" aria-hidden="true">+</span>
              New player
            </button>
          </li>
        )}
      </ul>

      {creating && (
        <div className="card pf-form-card">
          <NewPlayerForm
            suggestIndex={list.length}
            onCreate={create}
            onCancel={() => { setCreating(false); window.setTimeout(() => newBtnRef.current?.focus(), 0); }}
          />
        </div>
      )}

      <div className="pf-footer">
        <div className="row">{importButton}</div>
        {storageNote}
      </div>

      {toDelete && (
        <Modal
          title={`Delete ${toDelete.name}?`}
          onClose={() => setToDelete(null)}
          footer={
            <div className="row pf-modal-actions">
              <button type="button" className="btn" onClick={() => setToDelete(null)}>Keep it</button>
              <button type="button" className="btn btn-ghost" onClick={() => { void exportProfile(toDelete); }}>Export first</button>
              <button type="button" className="btn btn-danger" onClick={confirmDelete}>Delete {toDelete.name}</button>
            </div>
          }
        >
          <p>
            This removes {toDelete.name}'s progress, practice history and recordings from this computer.
            It can't be undone.
          </p>
          <p className="muted small">Want to keep a copy? Export a backup first — it keeps progress and recordings, and you can import it again any time.</p>
        </Modal>
      )}
    </section>
  );
}
