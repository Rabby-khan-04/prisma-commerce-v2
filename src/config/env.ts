import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().default(4000),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRE_AT: z.string(),
  JWT_REFRESH_EXPIRE_AT: z.string(),
  CORS_ORIGINS: z.string().transform((val) => val.split(",")),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const fieldErrors = z.flattenError(result.error).fieldErrors;
  console.error("Invalid environment variables:", fieldErrors);

  process.exit(1);
}

export const env = result.data;
