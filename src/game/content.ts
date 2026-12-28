export type Resource = 'wood' | 'stone' | 'fiber' | 'crystal' | 'slime' | 'shells' | 'ice' | 'obsidian';
export const RES: Record<Resource, { name: string; icon: string; color: string }> = {
  wood: { name: 'Wood', icon: '🪵', color: '#b07a45' },
  stone: { name: 'Stone', icon: '🪨', color: '#9a9a9a' },
  fiber: { name: 'Fiber', icon: '🌿', color: '#6abf4b' },
  crystal: { name: 'Crystal', icon: '💎', color: '#8fd3ff' },
  slime: { name: 'Slime', icon: '🟢', color: '#9cf02a' },
  shells: { name: 'Shells', icon: '🐚', color: '#f6c9b5' },
  ice: { name: 'Ice', icon: '🧊', color: '#bfe8ff' },
  obsidian: { name: 'Obsidian', icon: '🔮', color: '#7a5aa0' },
};
export const RES_ORDER: Resource[] = ['wood', 'stone', 'fiber', 'crystal', 'slime', 'shells', 'ice', 'obsidian'];

export type StructureType = 'home' | 'dock' | 'treehouse' | 'boat' | 'lamp';
export interface Recipe { type: StructureType; name: string; icon: string; desc: string; cost: Partial<Record<Resource, number>>; place: 'land' | 'shore' | 'water' }
export const RECIPES: Recipe[] = [
  { type: 'home', name: 'Home', icon: '🏠', desc: 'A cosy log cabin you can walk into.', cost: { wood: 20, stone: 10, fiber: 6 }, place: 'land' },
  { type: 'dock', name: 'Dock', icon: '⚓', desc: 'Plank pier from the beach out over the water.', cost: { wood: 14, stone: 4 }, place: 'shore' },
  { type: 'treehouse', name: 'Tree House', icon: '🌳', desc: 'Lookout deck high in a giant tree, with a ramp.', cost: { wood: 26, fiber: 10, crystal: 2 }, place: 'land' },
  { type: 'boat', name: 'Boat', icon: '⛵', desc: 'Sail between islands. Sharks cannot reach you aboard.', cost: { wood: 16, fiber: 8 }, place: 'water' },
  { type: 'lamp', name: 'Crystal Lamp', icon: '💡', desc: 'Glowing crystal post that lights up your island.', cost: { stone: 3, crystal: 2 }, place: 'land' },
];

export const SHARK_NAMES = ['Great White', 'Hammerhead', 'Blacktip', 'Whale', 'Bull'];
