// PreToolUse hook for Bash and PowerShell: a real ElevenLabs run (voice, sound
// effects or music without --dry-run) asks the owner first, whatever the
// permission mode. AGENTS.md says to ask; a rule in a prompt is no guarantee,
// and credits are scarce.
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
  // Each chained part is judged alone, so a dry run next to a real run
  // doesn't excuse the real one.
  const paid = command
    .split(/&&|\|\||[;|\n]/)
    .filter((part) => /\b(npm|pnpm|yarn|bun)\b.*\brun\s+(voice|sfx|music)\b/.test(part) || /\b(node|bun)\b.*generate-(voice|sfx|music)\.mjs/.test(part))
    .filter((part) => !/--dry-run\b/.test(part));
  if (!paid.length) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: `This spends ElevenLabs credits (no --dry-run): ${paid[0].trim().slice(0, 160)}`,
      },
    }),
  );
});
