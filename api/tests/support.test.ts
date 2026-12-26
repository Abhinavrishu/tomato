// Checks support answers with a fake AI, so no key is needed and nothing is billed.
// Run with: npm test
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as ask } from "../src/app/api/support/ask/route.ts";
import { getPool } from "../src/lib/db.ts";
import { closeQueue } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { delayReasons } from "../src/modules/support/delay-reasons.ts";
import { answerSchema } from "../src/modules/support/schemas.ts";
import { runTool } from "../src/modules/support/tools.ts";
import { jsonRequest, makeActors, newOrder } from "./helpers.ts";

let actors: Awaited<ReturnType<typeof makeActors>>;
let orderId: string;

beforeAll(async () => {
  actors = await makeActors();
  orderId = (await newOrder(actors.customer.token, actors.restaurant.id)).id;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
  await closeQueue();
});

function toolCall(name: string, input: unknown) {
  return {
    stop_reason: "tool_use",
    content: [{ type: "tool_use", id: "toolu_1", name, input }],
  };
}

// Replaces fetch with a function that gives these replies one after another.
function fakeAi(...replies: unknown[]) {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  const fake = vi.fn();
  for (const reply of replies) fake.mockResolvedValueOnce(Response.json(reply));
  vi.stubGlobal("fetch", fake);
  return fake;
}

async function askAs(token: string, body: unknown) {
  return await ask(jsonRequest(token, body));
}

async function answerFor(body: unknown) {
  const response = await askAs(actors.customer.token, body);
  return answerSchema.parse(await response.json());
}

describe("POST /api/support/ask", () => {
  it("runs the tool the AI asks for and returns its answer", async () => {
    const fake = fakeAi(toolCall("get_order", { order_id: orderId }), {
      stop_reason: "end_turn",
      content: [{ type: "text", text: "Your order is placed." }],
    });

    const answer = await answerFor({ question: "Where is my food?" });

    expect(answer).toEqual({ answer: "Your order is placed.", source: "ai" });
    const secondBody = String(fake.mock.calls[1][1].body);
    expect(secondBody).toContain("tool_result");
    expect(secondBody).toContain("PLACED");
  });

  it("uses the template when there is no key or the AI fails", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const noKey = await answerFor({ question: "Where is my food?" });
    expect(noKey.source).toBe("template");
    expect(noKey.answer).toContain("Your order is placed.");

    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    expect((await answerFor({ question: "Hello" })).source).toBe("template");

    fakeAi({ stop_reason: "refusal", content: [] });
    expect((await answerFor({ question: "Hello" })).source).toBe("template");
  });

  it("stops an AI that keeps calling tools", async () => {
    const call = toolCall("list_my_orders", {});
    const fake = fakeAi(call, call, call, call, call);

    expect((await answerFor({ question: "Hello" })).source).toBe("template");
    expect(fake).toHaveBeenCalledTimes(4);
  });

  it("never shows one customer another customer's order", async () => {
    const other = actors.otherCustomer;
    const response = await askAs(other.token, { question: "Status?", order_id: orderId });
    expect(response.status).toBe(404);

    // Even if the model is talked into asking for it.
    expect(await runTool(other.id, "get_order", { order_id: orderId })).toBe("Order not found");
    expect(await runTool(other.id, "list_my_orders", {})).toBe("[]");
  });

  it("refuses a rider and an empty question", async () => {
    expect((await askAs(actors.rider.token, { question: "Hi" })).status).toBe(403);
    expect((await askAs(actors.customer.token, { question: " " })).status).toBe(400);
  });
});

describe("delay reasons", () => {
  const base = { createdAt: new Date(), acceptedAt: null, hasRider: false, riderSignal: false };
  const hourAgo = new Date(Date.now() - 3_600_000);

  it("follow plain rules", () => {
    expect(delayReasons({ ...base, status: "PLACED" })).toEqual([]);
    expect(delayReasons({ ...base, status: "PLACED", createdAt: hourAgo })[0]).toContain("accepted");
    expect(delayReasons({ ...base, status: "ACCEPTED", acceptedAt: hourAgo })[0]).toContain("longer");
    expect(delayReasons({ ...base, status: "READY" })[0]).toContain("looking for a rider");
    expect(delayReasons({ ...base, status: "PICKED_UP", hasRider: true })[0]).toContain("signal");
    expect(delayReasons({ ...base, status: "DELIVERED", createdAt: hourAgo })).toEqual([]);
  });
});
