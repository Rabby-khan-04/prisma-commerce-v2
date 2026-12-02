import type { NextFunction, Request, Response } from "express";
import {
  applyCookieDirectives,
  type AuthenticateRequest,
  type CookieDirective,
  type JwtPayload,
} from "../auth";
import { generateResponse, type PaginationMeta } from "../utils/response";

export interface RequestContext<
  B = unknown,
  Q = unknown,
  P = Record<string, string>,
> {
  body: B;
  query: Q;
  params: P;
  user?: JwtPayload;
  cookies: Record<string, string> | undefined;
}

export interface ActionResult<T = unknown> {
  data: T;
  message?: string;
  status?: number;
  cookies?: CookieDirective[];
  meta?: PaginationMeta;
}

export function controller<
  B = unknown,
  Q = unknown,
  P = Record<string, string>,
>(
  handler: (ctx: RequestContext<B, Q, P>) => Promise<ActionResult | void>,
  options?: { status?: number },
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const context: RequestContext = {
      body: req.body,
      query: req.query,
      params: req.params as Record<string, string>,
      cookies: req.cookies,
      user: (req as AuthenticateRequest).user,
    };

    try {
      const result = await handler(context as RequestContext<B, Q, P>);

      if (!result) return res.status(204).send();

      if (result.cookies?.length) {
        applyCookieDirectives(res, result.cookies);
      }

      const status = result.status ?? options?.status ?? 200;
      return res
        .status(status)
        .json(
          generateResponse(
            result.data,
            result.message ?? "Success",
            result.meta,
          ),
        );
    } catch (error) {
      return next(error);
    }
  };
}
