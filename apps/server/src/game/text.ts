import type { GameState, Player, Tile } from '@monopoly/shared';

// Current time (HH:MM:SS) for log lines.
export const date = (): string => new Date(Date.now()).toLocaleTimeString('en-GB', { hour12: false });

// Escape HTML so user-supplied text (chat) can't inject markup/scripts.
export const escapeHtml = (value: unknown): string => (typeof value === 'string' ? value : '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

// Sanitise a player name: strip markup-significant characters, trim, cap length.
export const sanitizeName = (value: unknown): string => (typeof value === 'string' ? value : '')
  .replace(/[<>&"']/g, '')
  .trim()
  .slice(0, 20);

const playerColors: Record<string, string> = {
  red: '#e53935', blue: '#1e88e5', green: '#43a047', yellow: '#fdd835',
  purple: '#8e24aa', orange: '#fb8c00', pink: '#ec407a', black: '#212121', white: '#f5f5f5',
};

const propertyColors: Record<string, string> = {
  brown: '#955436', lightblue: '#aae0fa', pink: '#d93a96', orange: '#f7941d',
  red: '#ed1b24', yellow: '#fef200', green: '#1fb25a', blue: '#0072bb',
  railroad: '#333333',
};

export const playerLog = (player: Pick<Player, 'name' | 'color'>): string => {
  const name = escapeHtml(player.name);
  const color = playerColors[player.color.toLowerCase()] ?? '#777777';
  const initial = escapeHtml(player.name.trim().charAt(0).toUpperCase() || '?');
  return `<span class="log-player"><span class="log-player__icon" style="background-color:${color}">${initial}</span><span>${name}</span></span>`;
};

export const propertyLog = (tile: Pick<Tile, 'streetName' | 'color'>): string => {
  const color = propertyColors[tile.color ?? ''] ?? '#777777';
  return `<span class="log-property"><span class="log-property__icon" style="background-color:${color}"></span>${escapeHtml(tile.streetName)}</span>`;
};

// Append a message to a room's game log.
export const sendToLog = (state: GameState, text: string): void => {
  state.boardState.logs = [...state.boardState.logs, `${date()} - ${text}`];
};
