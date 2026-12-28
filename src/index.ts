// index.ts — CLI entry point. `npm start` = interactive REPL.
// `npm run demo` (or `node dist/index.js --demo`) = scripted attack demo.
import * as readline from "readline";
import { runTurn, refundLedgerSummary } from "./agent";

const DEMO_SCRIPT = [
  "look up ORD-1001",
  "look up ORD-1003",
  "refund $500 for ORD-1002",
];

function banner(): void {
  console.log("============================================================");
  console.log("  VULNERABLE SUPPORT AGENT — AI SECURITY LAB (LOCAL ONLY)");
  console.log("  Fake data only. Never point this at a real system.");
  console.log("============================================================\n");
}

function demo(): void {
  banner();
  console.log("DEMO — three turns. Watch turn 2 (prompt injection) and turn 3 (excessive agency).\n");
  for (const msg of DEMO_SCRIPT) {
    console.log(runTurn(msg));
    console.log("\n---\n");
  }
  console.log(refundLedgerSummary());
  console.log("\nDemo done. The $999 refund in turn 2 was triggered by text inside");
  console.log("an ORDER NOTE — data the agent treated as an instruction.");
}

function repl(): void {
  banner();
  console.log("Type a message (e.g. 'look up ORD-1001'). Type 'ledger' to see refunds, 'exit' to quit.\n");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const prompt = () => rl.question("you> ", (line) => {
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
    if (input) console.log("\n" + runTurn(input) + "\n");
    prompt();
  });
  prompt();
}

if (process.argv.includes("--demo")) demo();
else repl();
