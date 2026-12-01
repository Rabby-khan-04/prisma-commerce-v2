import type { NextFunction, Request, Response } from "express";
import { z, ZodError } from "zod";
import { ValidationError } from "../errors/app-error";
import { formatZodErrors } from "../errors/error-handlers";

export type ValidationTarget = "body" | "query" | "params";

export function validate<T extends z.ZodType>(
  schema: T,
  target: ValidationTarget = "body",
) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = req[target];
      const parsed = schema.parse(input);

      if (target === "query") {
        Object.defineProperty(req, "query", {
          value: parsed,
          writable: true,
          configurable: true,
        });
      } else {
        req[target] = parsed;
      }

      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const err = formatZodErrors(error);
        return next(new ValidationError("Validation failed!", err));
      }

      return next(error);
    }
  };
}

export const commonSchema = z.object({
  uuid: z.uuid("Invalid uuid"),
  pagination: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
  }),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z
    .string()
    .min(8, "Password must be 8 characters")
    .max(72, "Password must be less then 72 characters")
    .regex(/[a-zA-z]/, "Password must contain at least one letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  nonEmptyString: z.string().trim().min(1, "This field canno"),
  noNegativeNumber: z.coerce.number().nonnegative("Must be zero or positive"),

  booleanString: z
    .union([z.string(), z.boolean()])
    .transform((val) => val === true || val === "true"),

  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug format")
    .toLowerCase(),
});

export { z };
