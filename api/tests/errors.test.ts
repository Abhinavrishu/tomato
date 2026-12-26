// Checks that every kind of error becomes {"error":{"code","message","details"}}.
// Run with: npm test
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError, errorResponse, readJsonBody } from "../src/lib/errors.ts";

describe("errorResponse", () => {
  it("keeps the status, code, message and details of an AppError", async () => {
    const error = new AppError(409, "ILLEGAL_MOVE", "Not allowed", { from: "READY" });
    const response = errorResponse(error);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: { code: "ILLEGAL_MOVE", message: "Not allowed", details: { from: "READY" } },
    });
  });

  it("turns a Zod validation failure into 400", async () => {
    const result = z.object({ riders: z.int() }).safeParse({ riders: "many" });
    const response = errorResponse(result.error);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it("never sends the text of an unexpected error to the caller", async () => {
    // Keeps the expected log line out of the test output.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = errorResponse(new Error("password is hunter2"));

    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("hunter2");
    log.mockRestore();
  });
});

describe("readJsonBody", () => {
  it("rejects a body that is not JSON with 400", async () => {
    const request = new Request("http://test", { method: "POST", body: "not json" });

    await expect(readJsonBody(request)).rejects.toMatchObject({
      status: 400,
      code: "INVALID_JSON",
    });
  });
});
