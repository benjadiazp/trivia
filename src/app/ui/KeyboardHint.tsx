// A quiet line listing the host's keyboard shortcuts. Only shown on devices
// with a mouse (a phone or tablet has no keyboard to use them).
export default function KeyboardHint({ keys }: { keys: [key: string, action: string][] }) {
  return (
    <p className="hidden pointer-fine:flex flex-wrap justify-center lg:justify-start gap-x-4 gap-y-1 text-sm text-ink-soft/80">
      {keys.map(([key, action]) => (
        <span key={key}>
          <kbd className="px-1.5 py-0.5 rounded-md bg-white border border-violet-100 font-sans font-bold text-violet-500 shadow-soft">
            {key}
          </kbd>{" "}
          {action}
        </span>
      ))}
    </p>
  );
}
