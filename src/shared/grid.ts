import type { BBox } from './types';
import { normalizeBBox, normalizeLon, longitudeSpan } from './geo';

export const MAX_GRID_CELLS = 1000;
export const ALLOWED_CELL_DEGS = [0.1, 0.25, 0.5, 1, 2, 2.5, 5] as const;
export function computeGridDimensions(bbox: BBox, cellDeg: number) {
  const rows = Math.max(1, Math.ceil((bbox[3] - bbox[1]) / cellDeg));
  const cols = Math.max(1, Math.ceil(longitudeSpan(bbox) / cellDeg));
  return { rows, cols, totalCells: rows * cols };
}
export function selectFittedCellDeg(
  bbox: BBox,
  preferred: number,
  maxCells = MAX_GRID_CELLS,
) {
  let cellDeg = preferred;
  if (computeGridDimensions(bbox, preferred).totalCells > maxCells) {
    cellDeg =
      ALLOWED_CELL_DEGS.find(
        (d) => computeGridDimensions(bbox, d).totalCells <= maxCells,
      ) ?? 5;
    // Whole-world views require a coarser step than the manual choices.
    while (computeGridDimensions(bbox, cellDeg).totalCells > maxCells)
      cellDeg *= 2;
  }
  return {
    cellDeg,
    adjusted: cellDeg !== preferred,
    ...computeGridDimensions(bbox, cellDeg),
  };
}
export function snapBBox(bbox: BBox, step: number): BBox {
  const lower = (v: number) => Math.floor(v / step) * step;
  const upper = (v: number) => Math.ceil(v / step) * step;
  return normalizeBBox([
    lower(bbox[0]),
    lower(bbox[1]),
    upper(bbox[0] + longitudeSpan(bbox)),
    upper(bbox[3]),
  ]);
}
export function gridCenters(bbox: BBox, step: number) {
  const { cols, totalCells } = computeGridDimensions(bbox, step);
  return Array.from({ length: totalCells }, (_, i) => {
    const west = (i % cols) * step;
    const south = bbox[1] + Math.floor(i / cols) * step;
    return {
      lon: normalizeLon(
        bbox[0] + (west + Math.min(west + step, longitudeSpan(bbox))) / 2,
      ),
      lat: (south + Math.min(south + step, bbox[3])) / 2,
    };
  });
}
