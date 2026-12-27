export type Actor = { id: string; token: string };
export type Point = { lat: number; lng: number };
export type Reply = { status: number; data: unknown };

export const baseUrl = process.argv[2] ?? "https://localhost";

type Options = { token?: string; body?: unknown; headers?: Record<string, string> };

export async function call(path: string, options: Options = {}): Promise<Reply> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const response = await fetch(baseUrl + path, {
    method: options.body === undefined ? "GET" : "POST",
    headers,
    body: typeof options.body === "string" ? options.body : JSON.stringify(options.body),
  });
  return { status: response.status, data: await response.json() };
}

export const problems = new Map<string, number>();

export function countProblem(kind: string): void {
  problems.set(kind, (problems.get(kind) ?? 0) + 1);
}
