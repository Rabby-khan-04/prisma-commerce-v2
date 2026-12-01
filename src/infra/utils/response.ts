export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPage: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface ApiResponse<T = unknown> {
  success: true;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export function generateResponse<T>(
  data: T,
  message: string = "Success",
  meta?: PaginationMeta,
): ApiResponse<T> {
  return {
    success: true,
    message,
    data,
    ...(meta && { meta }),
  };
}

export function parsePagination(
  page?: number | string,
  limit?: number | string,
) {
  page = Math.floor(Number(page));
  limit = Math.floor(Number(limit));

  if (Number.isNaN(page)) page = 1;
  if (Number.isNaN(limit)) limit = 10;

  page = Math.min(Math.max(page, 1), 999);
  limit = Math.min(Math.max(limit, 10), 50);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}
