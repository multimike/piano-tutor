import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioEngine } from './audio/audioEngine';
import { MidiManager } from './midi/midiIO';
import { RecordingStore } from './profile/recordings';
import { ProfileStore } from './profile/store';
import { App } from './ui/App';
import { AppProvider } from './ui/AppContext';
import type { Services } from './ui/services';
import './ui/styles.css';

const services: Services = {
  midi: new MidiManager(),
  audio: new AudioEngine(),
  profiles: new ProfileStore(),
  recordings: new RecordingStore(),
  lights: null,
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider services={services}>
      <App />
    </AppProvider>
  </StrictMode>,
);
