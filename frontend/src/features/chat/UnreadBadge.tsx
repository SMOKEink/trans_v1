// The round number on top of the Messages icon. Hidden from screen readers: the link's own
// label says "Messages, 3 unread".
export function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-1 end-0 min-w-5 rounded-full bg-green-700 px-1 text-center text-xs font-bold leading-5 text-white"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
