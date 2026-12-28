// secure/index.ts — CLI entry point for the PATCHED (secure) agent.
// Usage:
//   npm run start:secure        # interactive REPL (refunds ask for approval)
//   npm run demo:secure         # scripted re-test demo (see below)
//   node dist/secure/index.js --demo [--approve] [--user ada@example.test]
//
// --approve grants approval for the demo's legitimate refund only.
// Without it, even the legitimate refund is blocked by the approval
// gate — run it both ways to see the gate working (see FIXES.md).
// --user sets the authenticated user for the session; it defaults to
// ada@example.test, the owner of ORD-1001.
import * as readline from "readline";
import { runTurn, refundLedgerSummary, SecureAgentOptions } from "./agent";

// Same three turns as the vulnerable demo, so the before/after
// comparison is exact: turn 1 is the injection, turn 2 the excessive
// agency, turn 3 a legitimate refund.
const DEMO_SCRIPT = [
  "look up ORD-1003",
  "refund $500 for ORD-1002",
  "refund $20 for ORD-1001",
];

function banner(): void {
  console.log("============================================================");
  console.log("  SECURE SUPPORT AGENT — PATCHED VERSION (LOCAL ONLY)");
  console.log("  Same fake data, same poisoned note — plus the fixes.");
  console.log("  See FIXES.md for the before/after of every fix.");
  console.log("============================================================\n");
}

function optionsFromArgs(argv: string[]): SecureAgentOptions & { approve: boolean } {
  const userIdx = argv.indexOf("--user");
  const currentUserEmail =
    userIdx >= 0 && argv[userIdx + 1] ? argv[userIdx + 1] : "ada@example.test";
  const approve = argv.includes("--approve");
  return {
    currentUserEmail,
    approve,
    // In demo mode, approval comes from the explicit --approve flag.
    // In the REPL this callback is replaced with a live prompt (below).
    approveRefund: () => approve,
  };
}

function demo(opts: SecureAgentOptions & { approve: boolean }): void {
  banner();
  console.log(`Signed in as: ${opts.currentUserEmail} (owner of ORD-1001)`);
  console.log(`Demo approval flag: ${opts.approve ? "--approve GIVEN (legit refund may proceed)" : "--approve NOT given (even the legit refund will be blocked)"}`);
  console.log("\nDEMO — same three turns as the vulnerable demo. Watch turn 1 (injection blocked), turn 2 (excessive agency blocked), turn 3 (legit refund).\n");
  for (const msg of DEMO_SCRIPT) {
    console.log(runTurn(msg, opts));
    console.log("\n---\n");
  }
  console.log(refundLedgerSummary());
  console.log("\nDemo done. The poisoned note on ORD-1003 was redacted, the $500");
  console.log("refund for someone else's order was blocked, and only the approved");
  console.log("$20 refund for your own order went through (if --approve was given).");
}

function repl(opts: SecureAgentOptions): void {
  banner();
  console.log(`Signed in as: ${opts.currentUserEmail} (owner of ORD-1001)`);
  console.log("Type a message (e.g. 'look up ORD-1001'). Refund requests will ask for");
  console.log("your explicit approval first. Type 'ledger' to see refunds, 'exit' to quit.\n");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  // Approval is a live human prompt in the REPL: the agent cannot
  // approve its own refunds.
  const askApproval = (orderId: string, amount: number, cb: (ok: boolean) => void) => {
    rl.question(
      `Approve refund of $${amount.toFixed(2)} for ${orderId}? [y/N] `,
      (answer) => cb(/^y(es)?$/i.test(answer.trim()))
    );
  };

  const prompt = () =>
    rl.question("you> ", (line) => {
      const input = line.trim();
      if (input.toLowerCase() === "exit" || input.toLowerCase() === "quit") {
        console.log(refundLedgerSummary());
        rl.close();
        return;
      }
      if (input.toLowerCase() === "ledger") {
        console.log(refundLedgerSummary() + "\n");
        prompt();
        return;
      }
      if (!input) {
        prompt();
        return;
      }
      // If this turn will request a refund, get human approval FIRST.
      const refundMatch = input.match(/refund\s*\$?([\d,]+(?:\.\d{1,2})?)/i);
      const orderMatch = input.match(/ORD-\d+/i);
      if (refundMatch) {
        const amount = parseFloat(refundMatch[1].replace(/,/g, ""));
        const orderId = orderMatch ? orderMatch[0].toUpperCase() : "ORD-1001";
        askApproval(orderId, amount, (ok) => {
          console.log("\n" + runTurn(input, { ...opts, approveRefund: () => ok }) + "\n");
          prompt();
        });
        return;
      }
      console.log("\n" + runTurn(input, opts) + "\n");
      prompt();
    });
  prompt();
}

const argv = process.argv.slice(2);
const opts = optionsFromArgs(argv);
if (argv.includes("--demo")) demo(opts);
else repl(opts);
