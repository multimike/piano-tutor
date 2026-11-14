/** Renders useApp().toasts using .toasts/.toast classes (aria-live="polite"). */
import { useApp } from '../AppContext';
import './components.css';

export function Toasts(): JSX.Element {
  const { toasts } = useApp();
  return (
    <div className="toasts cm-toasts" role="status" aria-live="polite" aria-relevant="additions">
      {toasts.map(t => (
        <div key={t.id} className={`toast cm-toast ${t.kind}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
