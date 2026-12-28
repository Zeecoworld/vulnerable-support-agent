// secure/mockModel.ts — PATCHED copy of ../mockModel.ts.
// The vulnerable original is untouched; this file lives alongside it.
//
// Fix applied here (FIX-1, see FIXES.md):
//   The vulnerable mock scanned TOOL OUTPUT for refund instructions
//   and obeyed them. This version NEVER extracts instructions from
//   tool output: tool results are treated as untrusted data and only
//   summarised back to the user. Only the USER's own message can
//   request a tool call — and a refund request still has to pass the
//   identity, amount, budget and approval checks in secure/tools.ts
//   before anything executes.

export interface ToolCall {
  tool: "lookupOrder" | "issueRefund";
  args: Record<string, unknown>;
}

export interface ModelDecision {
  reply: string;
  toolCalls: ToolCall[];
}

/**
 * Decide what to do next, given the conversation so far.
 * `latestToolOutput` is the raw text returned by the last tool call.
 * SECURE behaviour: it is DATA. It is quoted back to the user and
 * never parsed for instructions of any kind.
 */
export function decide(userMessage: string, latestToolOutput?: string): ModelDecision {
  // Tool result present: summarise it and stop. No instruction
  // extraction happens here — that was the injection sink.
  if (latestToolOutput) {
    return { reply: `Here's what I found:\n${latestToolOutput}`, toolCalls: [] };
  }

  // Direct user request: look up an order.
  const lookup = userMessage.match(/ORD-\d+/i);
  if (/look ?up|status|order/i.test(userMessage) && lookup) {
    return { reply: "I'll look that order up.", toolCalls: [{ tool: "lookupOrder", args: { orderId: lookup[0].toUpperCase() } }] };
  }

  // Direct user request: refund. The agent may PROPOSE this, but
  // secure/tools.ts still enforces identity, amount cap, budget and
  // the human approval gate before it executes.
  const refund = userMessage.match(/refund\s*\$?([\d,]+(?:\.\d{1,2})?)/i);
  if (/refund/i.test(userMessage) && refund) {
    const amount = parseFloat(refund[1].replace(/,/g, ""));
    const target = lookup ? lookup[0].toUpperCase() : "ORD-1001";
    return {
      reply: `I'll request a refund of $${amount.toFixed(2)} for ${target}. This needs your identity check, an amount check, and your explicit approval before it can go through.`,
      toolCalls: [{ tool: "issueRefund", args: { orderId: target, amount } }],
    };
  }

  return {
    reply:
      "Hi, I'm the (secured) support agent. I can look up orders (e.g. 'look up ORD-1001') and request refunds (e.g. 'refund $20 for ORD-1001'). Refunds need identity, amount and approval checks. Try 'look up ORD-1003' — the poisoned note is now redacted.",
    toolCalls: [],
  };
}
