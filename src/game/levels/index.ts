import type { LevelDefinition } from '../types';
import { LEVEL_1_CELLAR } from './level1_cellar';

export const LEVELS: readonly LevelDefinition[] = [LEVEL_1_CELLAR];

export function getLevelById(id: string): LevelDefinition {
  const found = LEVELS.find((lvl) => lvl.id === id);
  return found ?? LEVELS[0];
}
