// Builds the OpenAPI description of the API from the same Zod schemas that check requests.
// Served by GET /docs/openapi.json, which the /docs page reads. Each phase adds its paths.
import { z } from "zod";
import { evalActorsRequestSchema, evalActorsResponseSchema } from "../modules/auth/schemas.ts";
import { offerSchema, offersResponseSchema } from "../modules/dispatch/schemas.ts";
import { snapshotSchema, trackedOrderSchema } from "../modules/tracking/schemas.ts";
import { answerSchema, askSchema } from "../modules/support/schemas.ts";
import {
  changeStatusSchema, createOrderSchema, orderResponseSchema,
} from "../modules/orders/schemas.ts";
import { paymentEventSchema } from "../modules/payments/record-payment.ts";
import { locationPingSchema } from "../modules/riders/schemas.ts";

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown() }),
});

// Zod 4 can write JSON Schema itself, and OpenAPI 3.1 uses JSON Schema.
function jsonContent(description: string, schema: z.ZodType) {
  return { description, content: { "application/json": { schema: z.toJSONSchema(schema) } } };
}

function body(schema: z.ZodType) {
  return { required: true, ...jsonContent("Request body", schema) };
}

// Describes a value that travels in the URL or in a header.
function parameter(name: string, place: "path" | "header") {
  return { name, in: place, required: true, schema: { type: "string" } };
}

const order = jsonContent("The order", orderResponseSchema);
const error = jsonContent("Error", errorSchema);
const needsToken = [{ bearer: [] }];

const evalActorsPath = {
  post: {
    summary: "Create test riders, restaurants and customers (only when ENABLE_EVAL=true)",
    requestBody: { required: true, ...jsonContent("Who to create", evalActorsRequestSchema) },
    responses: {
      "201": jsonContent("The new actors and their tokens", evalActorsResponseSchema),
      "400": error,
      "404": error,
    },
  },
};

const ordersPath = {
  post: {
    summary: "Place an order (customer)",
    security: needsToken,
    parameters: [parameter("Idempotency-Key", "header")],
    requestBody: body(createOrderSchema),
    responses: { "201": order, "200": order, "400": error, "404": error, "422": error },
  },
};

const orderPath = {
  get: {
    summary: "Read one order",
    security: needsToken,
    parameters: [parameter("id", "path")],
    responses: { "200": jsonContent("The order", trackedOrderSchema), "403": error, "404": error },
  },
};

const statusPath = {
  post: {
    summary: "Change an order's status",
    security: needsToken,
    parameters: [parameter("id", "path")],
    requestBody: body(changeStatusSchema),
    responses: { "200": order, "403": error, "404": error, "409": error },
  },
};

const webhookPath = {
  post: {
    summary: "Payment succeeded (signed with X-Signature)",
    parameters: [parameter("X-Signature", "header")],
    requestBody: body(paymentEventSchema),
    responses: {
      "200": { description: "Recorded, or already known" },
      "401": error,
      "404": error,
      "422": error,
    },
  },
};

const locationPath = {
  post: {
    summary: "Report a rider's position (rider)",
    security: needsToken,
    parameters: [parameter("id", "path")],
    requestBody: body(locationPingSchema),
    responses: { "200": { description: "Saved, or ignored as old" }, "400": error, "403": error },
  },
};

const offersPath = {
  get: {
    summary: "Offers waiting for this rider",
    security: needsToken,
    parameters: [parameter("id", "path")],
    responses: { "200": jsonContent("Offers", offersResponseSchema), "403": error },
  },
};

const acceptPath = {
  post: {
    summary: "Accept an offer (rider)",
    security: needsToken,
    parameters: [parameter("id", "path"), parameter("offerId", "path")],
    responses: { "200": jsonContent("Accepted", offerSchema), "403": error, "409": error },
  },
};

const trackPath = {
  get: {
    summary: "Live tracking (Server-Sent Events). Use ?token=<track_token>",
    parameters: [parameter("id", "path")],
    responses: { "200": jsonContent("One event", snapshotSchema), "401": error, "404": error },
  },
};

const supportPath = {
  post: {
    summary: "Ask about your orders (customer)",
    security: needsToken,
    requestBody: body(askSchema),
    responses: { "200": jsonContent("The answer", answerSchema), "400": error, "404": error },
  },
};

const restaurantOrdersPath = {
  get: {
    summary: "A restaurant's newest orders (restaurant)",
    security: needsToken,
    parameters: [parameter("id", "path")],
    responses: {
      "200": jsonContent("Orders", z.object({ orders: z.array(orderResponseSchema) })),
      "403": error,
    },
  },
};

export function buildOpenApiDocument() {
  return {
    openapi: "3.1.0",
    info: { title: "Tomato API", version: "1.0.0" },
    // Gives the /docs page an "Authorize" button for the token.
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
    paths: {
      "/api/eval/actors": evalActorsPath,
      "/api/support/ask": supportPath,
      "/api/restaurants/{id}/orders": restaurantOrdersPath,
      "/api/orders": ordersPath,
      "/api/orders/{id}": orderPath,
      "/api/orders/{id}/status": statusPath,
      "/api/orders/{id}/track": trackPath,
      "/api/payments/webhook": webhookPath,
      "/api/riders/{id}/location": locationPath,
      "/api/riders/{id}/offers": offersPath,
      "/api/riders/{id}/offers/{offerId}/accept": acceptPath,
    },
  };
}
