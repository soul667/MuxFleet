export function TerminalPane() {
  return (
    <div className="hidden h-full w-1/2 flex-col border-l border-neutral-800 bg-black">
      <div className="border-b border-neutral-800 px-3 py-2 text-xs text-neutral-400">
        Terminal
      </div>
      <div id="terminal-root" className="flex-1 overflow-hidden" />
    </div>
  );
}
