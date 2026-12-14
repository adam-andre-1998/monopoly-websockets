import { useSyncExternalStore } from 'react';

const root = '#leaderboard';
const subscribe = (notify: () => void) => {
  window.addEventListener('popstate', notify);
  window.addEventListener('hashchange', notify);
  window.addEventListener('rank-navigation', notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener('hashchange', notify);
    window.removeEventListener('rank-navigation', notify);
  };
};

export function useRankPage() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  if (hash !== root && !hash.startsWith(root + '?')) return null;
  return new URLSearchParams(hash.slice(root.length)).get('player') ?? '';
}

function navigate(hash: string) {
  history.pushState({ fromHash: location.hash }, '', hash);
  window.dispatchEvent(new Event('rank-navigation'));
}

export const openLeaderboard = () => navigate(root);
export const openProfile = (player: string) => navigate(root + '?' + new URLSearchParams({ player }).toString());

export function backFromRanks(profile: boolean) {
  const entry = history.state as { fromHash?: string } | null;
  if (entry?.fromHash !== undefined) {
    history.back();
    return;
  }
  // Direct links have no previous in-app screen.
  history.replaceState(null, '', profile ? root : location.pathname + location.search);
  window.dispatchEvent(new Event('rank-navigation'));
}
