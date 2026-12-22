// PreToolUse hook for Bash and PowerShell: a real ElevenLabs run (voice, sound
// effects or music without --dry-run) asks the owner first, whatever the
// permission mode. AGENTS.md says to ask; a rule in a prompt is no guarantee,
// and credits are scarce.
//
// It guards against an agent's honest mistake, not against one that hides the
// command (a variable, a script file). When it can't tell, it asks.
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  let command = "";
  try {
    command = String(JSON.parse(input).tool_input?.command ?? "");
  } catch {
    return; // Not a payload we understand: stay out of the way.
  }
  const MANAGERS = /^(npm|npx|pnpm|yarn|bun)(\.cmd|\.exe)?$/i;
  const RUNNERS = /^(node|bun|deno)(\.exe)?$/i;
  const PAID = /^(voice|sfx|music)$/;
  const SCRIPT = /generate-(voice|sfx|music)\.mjs$/;

  // Does this part of the command record for real?
  const paid = (part) => {
    // Quotes, grouping and redirection dropped, so `bash -c "npm run voice"`,
    // `(npm run voice)`, `$(npm run sfx)` and `npm run voice>log` all read the
    // same as the bare command.
    const tokens = part.replace(/["'`(){}<>$]/g, " ").split(/\s+/).filter(Boolean);
    const base = (t) => t.split(/[\\/]/).pop();
    const manager = tokens.findIndex((t) => MANAGERS.test(base(t)));
    if (manager >= 0) {
      // Any way of naming the script: `npm run voice`, `npm run-script voice`,
      // `npm --prefix x run voice`, `yarn voice`, `pnpm voice`.
      const script = tokens.findIndex((t, i) => i > manager && PAID.test(t));
      if (script >= 0) {
        // `npm run voice --dry-run` gives the flag to npm, not to the script,
        // which then records: only a --dry-run after a bare `--` counts
        // (yarn and bun pass flags on without one, but asking there is cheap).
        const dashes = tokens.indexOf("--", script);
        return !(dashes >= 0 && tokens.indexOf("--dry-run", dashes) >= 0);
      }
    }
    if (tokens.some((t) => RUNNERS.test(base(t)))) {
      const script = tokens.findIndex((t) => SCRIPT.test(t));
      // Flags before the script's path belong to node.
      if (script >= 0) return tokens.indexOf("--dry-run", script) < 0;
    }
    return false;
  };

  // Each chained part is judged alone, so a dry run next to a real run does
  // not excuse the real one. A lone & chains too; the & of 2>&1 does not.
  const parts = command.replace(/\d*>&\d+/g, " ").split(/&&|\|\||[;|&\n]/);
  const found = parts.find(paid);
  if (!found) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: `This may spend ElevenLabs credits (no --dry-run reaches the script): ${found.trim().slice(0, 160)}`,
      },
    }),
  );
});
