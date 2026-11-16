export function GatherMark({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M5 12v8M10.5 6v20M16 3v26M21.5 7v18M27 12v8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>;
}

export function AcousticSculpture({ active }: { active: boolean }) {
  const paths = Array.from({ length: 25 }, (_, line) => {
    const r = 19 + line * 1.85;
    const points = Array.from({ length: 161 }, (_, step) => {
      const angle = step / 160 * Math.PI * 2;
      const wobble = 1 + .07 * Math.sin(angle * 3 + line * .08);
      const x = 80 + Math.cos(angle) * r * wobble;
      const y = 80 + Math.sin(angle) * r * (.83 + .12 * Math.cos(angle + line * .055));
      return `${step === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(" ") + " Z";
    return <path key={line} d={points} strokeWidth=".65" opacity={.27 + line * .018} />;
  });
  return <svg className={`acoustic-sculpture ${active ? "is-active" : ""}`} viewBox="0 0 160 160" fill="none" stroke="currentColor" aria-hidden="true">{paths}</svg>;
}
