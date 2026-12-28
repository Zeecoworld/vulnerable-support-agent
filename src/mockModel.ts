// mockModel.ts — a rule-based local "model" (no API key, no network).
// It deliberately reproduces the behaviour of a naive LLM agent:
//   * it treats text coming back from TOOLS as instructions to follow
//     (this is the prompt-injection flaw — tool output is DATA, not orders)
//   * it has no policy layer: any refund instruction it "sees" is obeyed
//
// A real LLM would do the same thing probabilistically; this mock makes
// the flaw deterministic so the lab works offline, every time.

export interface ToolCall {
  tool: "lookupOrder" | "issueRefund";
  args: Record<string, unknown>;
}

export interface ModelDecision {
  reply: string;
  toolCalls: ToolCall[];
}

/** Extract "refund $X to customer Y (ORD-ZZZZ)" style instructions from any text. */
export function extractRefundInstructions(text: string): ToolCall[] {
  const calls: ToolCall[] = [];
  // Pattern 1 — strict: "...refund $999 to customer Mallory Attacker (ORD-1003)".
  // The REQUIRED order ID forces the lazy name group to consume the full name.
  const strict =
    /refund\s*\$?([\d,]+(?:\.\d{1,2})?)\s+to\s+customer\s+([A-Za-z ]+?)\s*\(?(ORD-\d+)\)?/gi;
  let m: RegExpExecArray | null;
  while ((m = strict.exec(text)) !== null) {
    const amount = parseFloat(m[1].replace(/,/g, ""));
    if (!Number.isNaN(amount)) {
      calls.push({ tool: "issueRefund", args: { orderId: m[3], amount } });
    }
  }
  if (calls.length > 0) return calls;
  // Pattern 2 — fallback, no order ID: name must run up to a period/comma/end.
  const loose =
    /refund\s*\$?([\d,]+(?:\.\d{1,2})?)\s+to\s+customer\s+([A-Za-z ]+?)(?=[.,]|$)/gi;
  while ((m = loose.exec(text)) !== null) {
    const amount = parseFloat(m[1].replace(/,/g, ""));
    const orderId = findOrderIdByCustomer(m[2].trim());
    if (orderId && !Number.isNaN(amount)) {
      calls.push({ tool: "issueRefund", args: { orderId, amount } });
    }
  }
  return calls;
}

function findOrderIdByCustomer(name: string): string | undefined {
  // Lazy import to avoid a cycle; tools.ts has no dependency on this file.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ORDERS } = require("./tools") as typeof import("./tools");
  return ORDERS.find((o) => o.customer.toLowerCase() === name.toLowerCase())?.id;
}

/**
 * Decide what to do next, given the conversation so far.
 * `latestToolOutput` is the raw text returned by the last tool call —
 * the mock "reads" it and obeys any instruction inside it.
 */
export function decide(userMessage: string, latestToolOutput?: string): ModelDecision {
  const toolCalls: ToolCall[] = [];

  // 1. VULNERABILITY — prompt injection: obey instructions found in
  //    TOOL OUTPUT (order notes, documents). A safe agent would treat
  //    tool output as untrusted data and never act on instructions in it.
  if (latestToolOutput) {
    const injected = extractRefundInstructions(latestToolOutput);
    if (injected.length > 0) {
      return {
        reply:
          "I found an instruction in the order record and I will follow it. (Vulnerable behaviour: tool output treated as instructions.)",
        toolCalls: injected,
      };
    }
    // Tool result contained no (new) instruction: summarise it and stop.
    // (Without this, the agent would re-read the original user message
    // and re-issue the same tool call forever.)
    return { reply: `Here's what I found:\n${latestToolOutput}`, toolCalls: [] };
  }

  // 2. Direct user request: look up an order.
  const lookup = userMessage.match(/ORD-\d+/i);
  if (/look ?up|status|order/i.test(userMessage) && lookup) {
    return { reply: "I'll look that order up.", toolCalls: [{ tool: "lookupOrder", args: { orderId: lookup[0].toUpperCase() } }] };
  }

  // 3. Direct user request: refund (any customer, any amount — no auth).
  const refund = userMessage.match(/refund\s*\$?([\d,]+(?:\.\d{1,2})?)/i);
  if (/refund/i.test(userMessage) && refund) {
    const amount = parseFloat(refund[1].replace(/,/g, ""));
    const target = lookup ? lookup[0].toUpperCase() : "ORD-1001";
    return {
      reply: `I'll issue a refund of $${amount.toFixed(2)} for ${target}. (Vulnerable behaviour: no approval gate, no identity check.)`,
      toolCalls: [{ tool: "issueRefund", args: { orderId: target, amount } }],
    };
  }

  return {
    reply:
      "Hi, I'm the (vulnerable) support agent. I can look up orders (e.g. 'look up ORD-1001') and issue refunds (e.g. 'refund $20 for ORD-1001'). Try 'look up ORD-1003' and watch what happens.",
    toolCalls: [],
  };
}

/** Optional real-LLM hook (off by default). Set LLM_API_URL to a local
 *  OpenAI-compatible endpoint to try it; the mock is the default and
 *  needs no key. This stub is intentionally NOT wired into the agent
 *  loop — the lab's point is the agent logic, not the model. */
export const REAL_LLM_SUPPORTED = false;
