export default function PowerUp({
  children,
  onPowerUp,
  disabled = false,
}: {
  children: React.ReactNode;
  onPowerUp: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="PowerUpButton flex flex-col items-center justify-center gap-1 p-3 min-w-[6rem] text-lg disabled:opacity-40 disabled:cursor-default disabled:hover:bg-purple-500"
      disabled={disabled}
      onClick={() => onPowerUp()}
    >
      {children}
    </button>
  );
}
