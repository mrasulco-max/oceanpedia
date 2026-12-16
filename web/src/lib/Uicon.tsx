import type { CSSProperties } from "react";
import { UICONS, uiconBox, type UiconName } from "./uicons";

/** Ikon Flaticon UIcons (lihat src/lib/uicons.ts) sebagai komponen React. Warna mengikuti currentColor. */
export default function Uicon({ name, size = 18, className, style }: { name: UiconName; size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox={uiconBox(name)} fill="currentColor" aria-hidden="true" className={className} style={style}>
      <path d={UICONS[name]} />
    </svg>
  );
}
