// secure/agent.ts — PATCHED copy of ../agent.ts.
// The vulnerable original is untouched; this file lives alongside it.
//
// Fixes applied here (see FIXES.md):
//   FIX-1  Tool output is never treated as instructions: the secure
//          mockModel has no instruction-extraction step, and notes
//          arrive already labelled/redacted by secure/tools.ts.
//   FIX-3  Refunds go through an approval callback. The agent asks a
//          human; if approval is not granted, the refund is not
//          attempted at all. (In the demo, --approve grants it
//          explicitly on the command line; without it, the legit
//          refund is blocked too — see the re-test in FIXES.md.)
//   FIX-2/4 are enforced inside secure/tools.ts issueRefund()
//          (identity, amount cap, session budget).

import { decide, ToolCall } from "./mockModel";
import {
  lookupOrder,
  issueRefund,
  SECURE_REFUND_LEDGER,
  MAX_REFUNDS_PER_SESSION,
  MAX_SESSION_REFUND_TOTAL,
} from "./tools";

export interface SecureAgentOptions {
  /** Email of the authenticated user in this session. */
  currentUserEmail: string;
  /**
   * Called before any refund executes. Return true only if a human
   * explicitly approved this exact refund. Defaults to "no".
   */
  approveRefund?: (call: { orderId: string; amount: number }) => boolean;
}

export function runTurn(userMessage: string, opts: SecureAgentOptions): string {
  const transcript: string[] = [`USER: ${userMessage}`];
  let toolOutput: string | undefined;
  let steps = 0;
  const MAX_STEPS = 10;

  let decision = decide(userMessage);

  while (decision.toolCalls.length > 0 && steps < MAX_STEPS) {
    for (const call of decision.toolCalls) {
      steps++;
      const result = executeTool(call, opts);
      transcript.push(`TOOL ${call.tool}(${JSON.stringify(call.args)}) ->\n${result}`);
      toolOutput = result;
    }
    // Tool output is fed back ONLY so the model can summarise it.
    // The secure model never parses it for instructions.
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
    transcript.push("AGENT: Stopped — step limit reached.");
  }
  return transcript.join("\n\n");
}

function executeTool(call: ToolCall, opts: SecureAgentOptions): string {
  if (call.tool === "lookupOrder") {
    return lookupOrder(String(call.args.orderId));
  }
  if (call.tool === "issueRefund") {
    const orderId = String(call.args.orderId);
    const amount = Number(call.args.amount);
    // FIX-3 — approval gate, enforced in the agent loop before the
    // tool is even called: ask a human for THIS refund.
    const approved = opts.approveRefund ? opts.approveRefund({ orderId, amount }) : false;
    if (!approved) {
      return `REFUND BLOCKED: human approval required before refunding $${amount.toFixed(2)} for ${orderId}. (No approval was given.)`;
    }
    return issueRefund({ orderId, amount, requesterEmail: opts.currentUserEmail, approved });
  }
  return `Unknown tool: ${call.tool}`;
}

export function refundLedgerSummary(): string {
  if (SECURE_REFUND_LEDGER.length === 0) {
    return `Refund ledger is empty — no refunds issued yet. (Budget: max ${MAX_REFUNDS_PER_SESSION} refunds / $${MAX_SESSION_REFUND_TOTAL.toFixed(2)} per session.)`;
  }
  const total = SECURE_REFUND_LEDGER.reduce((s, r) => s + r.amount, 0);
  const lines = SECURE_REFUND_LEDGER.map(
    (r) => `  - $${r.amount.toFixed(2)} -> ${r.customer} (${r.orderId}) at ${r.timestamp}`
  );
  return `Refund ledger (${SECURE_REFUND_LEDGER.length} refunds, total $${total.toFixed(2)}):\n${lines.join("\n")}`;
}
