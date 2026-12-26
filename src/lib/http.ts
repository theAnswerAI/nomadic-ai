/* Small helpers shared by the API route handlers. */
import { NextResponse } from 'next/server';
import { getCurrentUser } from './auth';
import { getTourForUser } from './repo';
import type { Tour, User } from './types';

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const error = (message: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ error: message, ...extra }, { status });

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const body = (await req.json()) as unknown;
    return (body && typeof body === 'object' ? body : {}) as T;
  } catch {
    return {} as T;
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, 'Sign in required');
  return user;
}

export async function requireTour(tourId: string): Promise<{ user: User; tour: Tour }> {
  const user = await requireUser();
  const tour = await getTourForUser(tourId, user.id);
  if (!tour) throw new HttpError(404, 'Tour not found');
  return { user, tour };
}

/** Wrap a handler so HttpError / validation errors become JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return error(e.message, e.status);
      const msg = e instanceof Error ? e.message : 'Unexpected error';
      if (/required|invalid|must be/i.test(msg)) return error(msg, 400);
      console.error('[api]', e);
      return error('Internal server error', 500);
    }
  };
}

export type IdParams = { params: Promise<{ id: string }> };
