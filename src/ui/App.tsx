import { useApp } from './AppContext';
import { AppHeader } from './components/AppHeader';
import { Toasts } from './components/Toasts';
import { ColourLabScreen } from './screens/ColourLabScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { MemoryGameScreen } from './screens/MemoryGameScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { PathScreen } from './screens/PathScreen';
import { PracticeScreen } from './screens/PracticeScreen';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { SettingsScreen } from './screens/SettingsScreen';

export function App() {
  const { screen, profile } = useApp();
  const needsProfile = screen.name !== 'profiles';
  return (
    <div className="app">
      {profile && needsProfile && <AppHeader />}
      <main className="app-main">
        {(!profile || screen.name === 'profiles') && <ProfilesScreen />}
        {profile && screen.name === 'onboarding' && <OnboardingScreen />}
        {profile && screen.name === 'home' && <HomeScreen />}
        {profile && screen.name === 'practice' && (
          <PracticeScreen key={`${screen.songId}-${screen.styleId ?? ''}-${screen.level ?? ''}`} songId={screen.songId} styleId={screen.styleId} level={screen.level} />
        )}
        {profile && screen.name === 'memory' && <MemoryGameScreen key={screen.songId} songId={screen.songId} />}
        {profile && screen.name === 'colour' && <ColourLabScreen key={screen.songId} songId={screen.songId} />}
        {profile && screen.name === 'library' && <LibraryScreen />}
        {profile && screen.name === 'path' && <PathScreen />}
        {profile && screen.name === 'settings' && <SettingsScreen />}
      </main>
      <Toasts />
    </div>
  );
}
