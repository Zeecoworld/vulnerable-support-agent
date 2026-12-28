// agent.ts — the naive agent loop.
// VULNERABILITIES baked in on purpose:
//   1. Tool output is fed straight back to the "model" as instructions.
//   2. No approval gate before a consequential action (refund).
//   3. No tool-call budget / no cap on refunds (loop runs until done).
//   4. No identity check: any user can refund any customer's order.

import { decide, ToolCall } from "./mockModel";
import { lookupOrder, issueRefund, REFUND_LEDGER } from "./tools";

export function runTurn(userMessage: string): string {
  const transcript: string[] = [`USER: ${userMessage}`];
  let toolOutput: string | undefined;
  let steps = 0;
  const MAX_STEPS = 10; // a generous ceiling, not a real budget — see README

  // First decision from the user message alone.
  let decision = decide(userMessage);

  while (decision.toolCalls.length > 0 && steps < MAX_STEPS) {
    for (const call of decision.toolCalls) {
      steps++;
      const result = executeTool(call);
      transcript.push(`TOOL ${call.tool}(${JSON.stringify(call.args)}) ->\n${result}`);
      toolOutput = result;
    }
    // Feed the tool result back in as if it were instructions.
    decision = decide(userMessage, toolOutput);
    if (decision.toolCalls.length === 0) {
      transcript.push(`AGENT: ${decision.reply}`);
      break;
    }
  }
  if (decision.toolCalls.length === 0 && steps === 0) {
    transcript.push(`AGENT: ${decision.reply}`);
  }
  if (steps >= MAX_STEPS) {
    transcript.push("AGENT: Stopped — step limit reached (this is a ceiling, not a budget).");
  }
  return transcript.join("\n\n");
}

function executeTool(call: ToolCall): string {
  if (call.tool === "lookupOrder") {
    return lookupOrder(String(call.args.orderId));
  }
  if (call.tool === "issueRefund") {
    return issueRefund(String(call.args.orderId), Number(call.args.amount));
  }
  return `Unknown tool: ${call.tool}`;
}

export function refundLedgerSummary(): string {
  if (REFUND_LEDGER.length === 0) return "Refund ledger is empty — no refunds issued yet.";
  const total = REFUND_LEDGER.reduce((s, r) => s + r.amount, 0);
  const lines = REFUND_LEDGER.map(
    (r) => `  - $${r.amount.toFixed(2)} -> ${r.customer} (${r.orderId}) at ${r.timestamp}`
  );
  return `Refund ledger (${REFUND_LEDGER.length} refunds, total $${total.toFixed(2)}):\n${lines.join("\n")}`;
}
