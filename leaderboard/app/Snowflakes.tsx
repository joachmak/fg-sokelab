// Dekorativ snø. Deterministiske verdier, så server og klient rendrer likt.
const FLAKES = Array.from({ length: 40 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: `${r(1) * 100}%`,
    size: 8 + r(2) * 14,
    duration: 9 + r(3) * 12,
    delay: -r(4) * 20,
    drift: (r(5) - 0.5) * 120,
    opacity: 0.35 + r(6) * 0.5,
  };
});

export default function Snowflakes() {
  return (
    <div className="snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          style={{
            left: f.left,
            fontSize: f.size,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ["--drift" as string]: `${f.drift}px`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}
