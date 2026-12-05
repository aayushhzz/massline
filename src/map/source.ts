// Guarded GeoJSON source update. A source can be missing during startup or after a style reload,
// so a missing source is skipped instead of throwing. The caller renders again once the style is ready.
export type SourceLike = { setData: (data: unknown) => void };
export type SourceMap = { getSource: (id: string) => SourceLike | undefined | null };

export function setSourceData(map: SourceMap, id: string, data: unknown): boolean {
  const src = map.getSource(id);
  if (!src) return false;
  src.setData(data);
  return true;
}
