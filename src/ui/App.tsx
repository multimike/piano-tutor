import { useEffect, useRef } from 'react';
import { useApp } from './AppContext';
import { AppHeader } from './components/AppHeader';
import { Toasts } from './components/Toasts';
import { CheckScreen } from './screens/CheckScreen';
import { ColourLabScreen } from './screens/ColourLabScreen';
import { CourseScreen } from './screens/CourseScreen';
import { CoursesScreen } from './screens/CoursesScreen';
import { HomeScreen } from './screens/HomeScreen';
import { JamScreen } from './screens/JamScreen';
import { LessonScreen } from './screens/LessonScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { MemoryGameScreen } from './screens/MemoryGameScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { PathScreen } from './screens/PathScreen';
import { PracticeScreen } from './screens/PracticeScreen';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { RecapScreen } from './screens/RecapScreen';
import { SettingsScreen } from './screens/SettingsScreen';

/**
 * After moving to another screen: start at the top of the page and put focus on the new screen's h1,
 * unless the screen already moved focus inside itself (e.g. a lesson's step heading).
 */
function useScreenStart(screen: unknown) {
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const page = document.scrollingElement ?? document.documentElement;
    if (page) page.scrollTop = 0;
    const main = mainRef.current;
    if (!main) return;
    const active = document.activeElement;
    if (active && active !== document.body && main.contains(active)) return;
    const h1 = main.querySelector<HTMLElement>('h1');
    if (!h1) return;
    if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
    h1.focus({ preventScroll: true });
  }, [screen]);
  return mainRef;
}

export function App() {
  const { screen, profile } = useApp();
  const needsProfile = screen.name !== 'profiles';
  const mainRef = useScreenStart(screen);
  return (
    <div className="app">
      {profile && needsProfile && <AppHeader />}
      <main className="app-main" ref={mainRef}>
        {(!profile || screen.name === 'profiles') && <ProfilesScreen />}
        {profile && screen.name === 'onboarding' && <OnboardingScreen />}
        {profile && screen.name === 'home' && <HomeScreen />}
        {profile && screen.name === 'jam' && (
          <JamScreen key={`${screen.progressionId ?? ''}|${screen.key ?? ''}|${screen.styleId ?? ''}`}
            progressionId={screen.progressionId} keyName={screen.key} styleId={screen.styleId} />
        )}
        {profile && screen.name === 'practice' && (
          <PracticeScreen key={`${screen.songId}-${screen.styleId ?? ''}-${screen.level ?? ''}`} songId={screen.songId} styleId={screen.styleId} level={screen.level} />
        )}
        {profile && screen.name === 'memory' && (
          <MemoryGameScreen key={`${screen.songId}-${screen.lesson?.stepId ?? ''}`} songId={screen.songId} lesson={screen.lesson} />
        )}
        {profile && screen.name === 'colour' && (
          <ColourLabScreen key={`${screen.songId}-${screen.lesson?.stepId ?? ''}`} songId={screen.songId} lesson={screen.lesson} />
        )}
        {profile && screen.name === 'library' && <LibraryScreen />}
        {profile && screen.name === 'path' && <PathScreen />}
        {profile && screen.name === 'settings' && <SettingsScreen />}
        {profile && screen.name === 'courses' && <CoursesScreen />}
        {profile && screen.name === 'course' && <CourseScreen key={screen.courseId} courseId={screen.courseId} />}
        {profile && screen.name === 'lesson' && (
          <LessonScreen
            key={`${screen.lessonId}-${screen.run ?? 0}`}
            courseId={screen.courseId}
            lessonId={screen.lessonId}
            stepId={screen.stepId}
          />
        )}
        {profile && screen.name === 'check' && (
          <CheckScreen
            key={`${screen.unitId ?? ''}-${screen.lessonId ?? ''}`}
            courseId={screen.courseId}
            unitId={screen.unitId}
            lessonId={screen.lessonId}
          />
        )}
        {profile && screen.name === 'recap' && <RecapScreen key={screen.courseId ?? 'all'} courseId={screen.courseId} />}
      </main>
      <Toasts />
    </div>
  );
}
