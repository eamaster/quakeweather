import { memo, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { copy, supportLinks } from '../config/support';

const { github, donation } = supportLinks(__PUBLIC_REPOSITORY__);
const paths = {
  heart: 'M20.5 5.5a5.5 5.5 0 0 0-7.8 0l-.7.7-.7-.7a5.5 5.5 0 0 0-7.8 7.8l8.5 8.2 8.5-8.2a5.5 5.5 0 0 0 0-7.8Z',
  star: 'm12 2 3.1 6.4 7 1-5 5 1.2 7L12 18l-6.3 3.4 1.2-7-5-5 7-1Z',
  close: 'M6 6l12 12M6 18 18 6',
  external: 'M6 18 18 6M6 6h12v12',
};

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="18" height="18" className="shrink-0" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

function subscribe(update: () => void) {
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
}

function SupportLink({ kind, online, compact = false }: {
  kind: 'star' | 'heart'; online: boolean; compact?: boolean;
}) {
  const star = kind === 'star';
  const url = star ? github : donation;
  const label = star ? copy.star : copy.support;
  if (!url) return null;
  const description = online ? `${label} · ${copy.external}` : copy.offline;
  return (
    <a className={`support-action support-${kind}`} role="link" aria-disabled={!online}
      href={online ? url : undefined} target="_blank" rel="noopener noreferrer"
      aria-label={online ? description : label} title={description}>
      <Icon name={kind} />
      {compact ? copy.shortStar : label}
      {!compact && <Icon name="external" />}
    </a>
  );
}

export default memo(function ProjectSupport() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  if (!github && !donation) return null;

  function restoreFocus() {
    // A narrower viewport can hide the sidebar while the dialog is open.
    const target = trigger.current?.getClientRects().length
      ? trigger.current
      : document.querySelector<HTMLElement>('[aria-controls="map-controls"]');
    target?.focus({ preventScroll: true });
  }

  return (
    <footer className="project-support shrink-0 border-t border-gray-200 dark:border-gray-700 px-4 py-2.5">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="support-action support-heart" ref={trigger}
          aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
          <Icon name="heart" />{copy.support}
        </button>
        <SupportLink kind="star" compact online={online} />
      </div>
      <p role="status" className="text-xs mt-1 empty:hidden">{!online && copy.offline}</p>
      {createPortal(
        <dialog ref={dialog} aria-labelledby="support-title" aria-describedby="support-intro"
          className="support-dialog custom-scrollbar" onClose={restoreFocus}>
          <form method="dialog">
            <header className="flex items-center justify-between gap-2">
              <h2 id="support-title" className="text-lg font-bold leading-tight">{copy.title}</h2>
              <button aria-label={copy.close} className="support-action support-dismiss shrink-0">
                <Icon name="close" />
              </button>
            </header>
            <p id="support-intro">{copy.intro}</p>
            {github && <div className="support-option">
              <SupportLink kind="star" online={online} />
              <p>{copy.discover}</p>
            </div>}
            {donation && <div className="support-option">
              <SupportLink kind="heart" online={online} />
              <p>{copy.contribute}</p>
              <p className="text-xs">{copy.terms}</p>
            </div>}
            <p role="status" className="mt-2 font-semibold empty:hidden">{!online && copy.offline}</p>
            <button className="support-action support-dismiss w-full mt-1">{copy.dismiss}</button>
          </form>
        </dialog>,
        document.body,
      )}
    </footer>
  );
});
