const BASE_PALETTE = [
  '#F97316', // bright orange
  '#1E3A8A', // royal blue
  '#16A34A', // court green
  '#A855F7', // purple accent
  '#FACC15', // gold
  '#0EA5E9', // sky blue
  '#F43F5E', // crimson
  '#14B8A6', // teal
  '#FB923C', // light orange
  '#4ADE80', // lime
  '#E879F9', // magenta
  '#6366F1', // indigo
  '#F59E0B', // amber
  '#22D3EE', // cyan
  '#94A3B8', // slate
  '#D946EF', // bright violet
];

export const buildColorPalette = (count: number): string[] => {
  if (count <= BASE_PALETTE.length) {
    return BASE_PALETTE.slice(0, count);
  }
  const palette = [...BASE_PALETTE];
  const goldenRatio = 0.61803398875;
  let hue = 0.12;
  while (palette.length < count) {
    hue = (hue + goldenRatio) % 1;
    const saturation = 65;
    const lightness = 58;
    palette.push(`hsl(${Math.round(hue * 360)} ${saturation}% ${lightness}%)`);
  }
  return palette;
};
