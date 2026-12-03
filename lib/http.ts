import { z } from "zod";

export class AppError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function body<T>(request: Request, schema: z.ZodType<T>) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    throw new AppError(400, "Expected a JSON request body.");
  }
  return schema.parse(payload);
}

export function errorMessage(error: unknown) {
  if (error instanceof AppError) return error.message;
  if (error instanceof z.ZodError) return error.issues.map((issue) => issue.message).join(" ");
  console.error(error instanceof Error ? error.name : "Unknown error");
  return "Unexpected server error.";
}

export function route<T extends unknown[]>(handler: (...args: T) => Response | Promise<Response>) {
  return async (...args: T) => {
    try {
      return await handler(...args);
    } catch (error) {
      const status = error instanceof AppError ? error.status : error instanceof z.ZodError ? 400 : 500;
      return Response.json({ error: errorMessage(error) }, { status });
    }
  };
}
