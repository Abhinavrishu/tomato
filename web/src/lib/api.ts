export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://localhost";

export type OrderStatus =
  | "PLACED" | "ACCEPTED" | "READY" | "PICKED_UP" | "DELIVERED" | "CANCELLED";

export type Order = {
  id: string;
  status: OrderStatus;
  payment_status: string;
  total: number;
  customer_id: string;
  restaurant_id: string;
  rider_id: string | null;
  drop: { lat: number; lng: number };
  items: { name: string; quantity: number; price: number }[];
};

type Options = { body?: unknown; headers?: Record<string, string> };

export async function apiRequest<Reply>(
  path: string, token: string | null, options: Options = {},
): Promise<Reply> {
  const headers: Record<string, string> = { ...options.headers };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(API_URL + path, {
    signal: AbortSignal.timeout(15_000),
    method: options.body === undefined ? "GET" : "POST",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? "The request failed");
  return data as Reply;
}

export function shortId(orderId: string): string {
  return orderId.slice(0, 4).toUpperCase();
}

export function rupees(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}
