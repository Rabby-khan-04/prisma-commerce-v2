import type { CookieOptions, Response } from "express";
import { env } from "../../../config/env";
import { parseDurationToMs } from "../utils/duration";

const isProduction = env.NODE_ENV === "production";
export const ACCESS_TOKEN_cookie = "accessToken" as const;
export const REFRESH_TOKEN_cookie = "refreshToken" as const;

export const baseCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/",
};

export const accessCookieOptions: CookieOptions = {
  ...baseCookieOptions,
  maxAge: parseDurationToMs(env.JWT_ACCESS_EXPIRE_AT, 15 * 60 * 1000),
};

export const refreshCookieOptions: CookieOptions = {
  ...baseCookieOptions,
  maxAge: parseDurationToMs(env.JWT_REFRESH_EXPIRE_AT, 7 * 24 * 60 * 60 * 1000),
};

export interface CookieDirective {
  action: "set" | "clear";
  name: string;
  value?: string;
  options: CookieOptions;
}

export function setCookie(
  name: string,
  value: string,
  options: CookieOptions,
): CookieDirective {
  return { action: "set", value, name, options };
}

export function clearCookie(
  name: string,
  options: CookieOptions,
): CookieDirective {
  return { action: "clear", name, options };
}

export function setCookies(token: {
  accessToken?: string;
  refreshToken?: string;
}): CookieDirective[] {
  const directive: CookieDirective[] = [];

  if (token.accessToken) {
    directive.push(
      setCookie(ACCESS_TOKEN_cookie, token.accessToken, accessCookieOptions),
    );
  }

  if (token.refreshToken) {
    directive.push(
      setCookie(REFRESH_TOKEN_cookie, token.refreshToken, refreshCookieOptions),
    );
  }

  return directive;
}

export function clearAuthCookies(): CookieDirective[] {
  return [
    clearCookie(ACCESS_TOKEN_cookie, accessCookieOptions),
    clearCookie(REFRESH_TOKEN_cookie, refreshCookieOptions),
  ];
}

export function applyCookieDirectives(
  res: Response,
  directives: CookieDirective[],
) {
  for (const directive of directives) {
    if (directive.action === "set") {
      res.cookie(directive.name, directive.value, directive.options);
    }

    if (directive.action === "clear") {
      res.clearCookie(directive.name, directive.options);
    }
  }
}
