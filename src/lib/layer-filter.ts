import type { Group, Layer } from "../contracts";

export interface IndexedLayer {
  layer: Layer;
  index: number;
}

/**
 * Search layer metadata without changing the underlying stack or selection
 * indices. Every search token must match somewhere in the layer's searchable
 * metadata, making multi-word searches predictable.
 */
export function filterLayers(
  layers: Layer[],
  groups: Group[],
  query: string,
): IndexedLayer[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groupNames = new Map(groups.map((group) => [group.id, group.name.toLowerCase()]));

  return layers
    .map((layer, index) => ({ layer, index }))
    .filter(({ layer }) => {
      if (terms.length === 0) return true;
      const searchable = [
        layer.name,
        layer.base.shape,
        layer.overlay.kind,
        layer.overlay.text,
        layer.overlay.glyph,
        layer.overlay.symbol,
        layer.overlay.file_path,
        layer.group_id ? groupNames.get(layer.group_id) ?? "" : "",
      ].join(" ").toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });
}
