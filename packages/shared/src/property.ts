import tileState, { colorGroups } from './tileState';
import type { BoardState } from './types';

export const getPropertyGroup = (tileId: number): number[] =>
  colorGroups[tileState[tileId]?.color ?? ''] ?? [tileId];

export const hasBuildingsInPropertyGroup = (ownedProps: BoardState['ownedProps'], tileId: number): boolean =>
  getPropertyGroup(tileId).some(id => (ownedProps[id]?.houses ?? 0) > 0);
