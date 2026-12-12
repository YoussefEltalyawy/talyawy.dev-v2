export default function NoiseOverlay({
  className = "opacity-[0.06] z-20",
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={`absolute inset-0 pointer-events-none ${className}`}
      style={{
        backgroundImage: "url('/noise.webp')",
        backgroundRepeat: "repeat",
        backgroundSize: "120px",
      }}
    />
  );
}
