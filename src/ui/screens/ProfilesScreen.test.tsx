// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Recording } from '../../core/types';
import { CORRUPT_BACKUP_KEY, MemoryStorage, ProfileStore, STORAGE_KEY } from '../../profile/store';
import { useApp } from '../AppContext';
import { createTestServices, renderWithApp, settle } from '../testUtils';
import { ProfilesScreen } from './ProfilesScreen';
import { readFileText } from './profiles/profileFiles';

/** The screen plus the app's toasts (App.tsx renders those). */
function WithToasts(): JSX.Element {
  const { toasts } = useApp();
  return (
    <>
      <ProfilesScreen />
      <ul aria-label="toasts">{toasts.map(t => <li key={t.id}>{t.message}</li>)}</ul>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

const rec = (id: string, profileId: string): Recording => ({
  id, profileId, songId: 'song-1', createdAt: '2026-11-01T10:00:00.000Z', bpm: 90, notes: [],
});

/** localStorage stand-in that is full: every profiles write fails. */
class FullStorage extends MemoryStorage {
  override setItem(key: string, value: string): void {
    if (key === STORAGE_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    super.setItem(key, value);
  }
}

function stubDownloads(): { names: string[]; blobs: Blob[] } {
  const out = { names: [] as string[], blobs: [] as Blob[] };
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: (b: Blob) => { out.blobs.push(b); return 'blob:test'; } });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { out.names.push(this.download); });
  return out;
}

describe('ProfilesScreen — data safety', () => {
  it('tidies up recordings left behind by deleted profiles when it opens', async () => {
    const services = createTestServices();
    const sam = services.profiles.create('Sam');
    await services.recordings.save(rec('mine', sam.id));
    await services.recordings.save(rec('orphan', 'profile-deleted-earlier'));
    renderWithApp(<ProfilesScreen />, { services, withProfile: false });
    await settle();
    await waitFor(async () => expect(await services.recordings.get('orphan')).toBeUndefined());
    expect(await services.recordings.get('mine')).toBeDefined();
  });

  it('does not sweep recordings when the profile list may be incomplete (unreadable data)', async () => {
    const services = createTestServices();
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{broken');
    services.profiles = new ProfileStore(storage);
    await services.recordings.save(rec('keep-me', 'profile-in-the-broken-data'));
    renderWithApp(<ProfilesScreen />, { services, withProfile: false });
    await settle();
    expect(await services.recordings.get('keep-me')).toBeDefined();

    // …and offers the kept copy of the unreadable data.
    expect(screen.getByText("Some saved data couldn't be read")).toBeTruthy();
    const dl = stubDownloads();
    fireEvent.click(screen.getByRole('button', { name: 'Download the copy' }));
    expect(dl.names).toEqual(['piano-tutor-unreadable-data.json']);
    expect(storage.getItem(CORRUPT_BACKUP_KEY)).toBe('{broken');
  });

  it('warns warmly when practice is not being saved and offers an export', async () => {
    const services = createTestServices();
    services.profiles = new ProfileStore(new FullStorage());
    renderWithApp(<ProfilesScreen />, { services }); // creates "Sam" — that save already fails
    await settle();
    expect(services.profiles.persistent).toBe(false);
    expect(screen.getByText("Your latest practice isn't being saved right now")).toBeTruthy();
    expect(screen.getByText(/storage on this computer is full/)).toBeTruthy();
    const dl = stubDownloads();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export Sam now' }));
    });
    await waitFor(() => expect(dl.names).toEqual(['piano-tutor-sam.json']));
  });

  it('shows no warning when everything saves', async () => {
    renderWithApp(<ProfilesScreen />);
    await settle();
    expect(screen.queryByText("Your latest practice isn't being saved right now")).toBeNull();
    expect(screen.queryByText("Some saved data couldn't be read")).toBeNull();
  });

  it('exports recordings with the profile and says so', async () => {
    const services = createTestServices();
    const lee = services.profiles.create('Lee');
    await services.recordings.save(rec('r1', lee.id));
    renderWithApp(<WithToasts />, { services, withProfile: false });
    await settle();
    const dl = stubDownloads();
    fireEvent.click(screen.getByRole('button', { name: 'More for Lee' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export backup' }));
    await waitFor(() => expect(dl.blobs).toHaveLength(1));
    const parsed = JSON.parse(await readFileText(dl.blobs[0])) as { recordings: Recording[] };
    expect(parsed.recordings.map(r => r.id)).toEqual(['r1']);
    expect(await screen.findByText(/Saved a backup of Lee \(with 1 recording\)/)).toBeTruthy();
  });
});
