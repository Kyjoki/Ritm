const SIZE = 60;

/** A ring that fills by `part` from 0 to 1. */
export function TodayRing({ part, stroke }: { part: number; stroke: number }) {
  const radius = (SIZE - stroke) / 2;
  const circle = { cx: SIZE / 2, cy: SIZE / 2, r: radius, strokeWidth: stroke };
  return (
    <svg className="today-ring" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      <circle {...circle} />
      <circle
        {...circle}
        className="today-ring-value"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - part}
        opacity={part ? 1 : 0}
      />
    </svg>
  );
}
