// Error normalization shared by every route. LLM and MCP failures carry a
// provider status/message; anything unknown degrades to a readable string.
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function describeError(error) {
  if (error instanceof ApiError) {
    return { status: error.status, message: error.message };
  }
  const status = Number(error?.status);
  if (Number.isInteger(status) && status >= 400 && status < 600) {
    const detail = error?.error?.message || error?.message || error?.cause?.message;
    return { status, message: String(detail ?? 'Request failed.') };
  }
  if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
    return { status: 499, message: 'Request aborted.' };
  }
  const message = error?.message || error?.cause?.message || String(error);
  return { status: 500, message: `Unexpected server error: ${message}` };
}

// Express 4 does not forward async rejections to the error middleware.
export function route(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

export function errorResponse(res, error) {
  const { status, message } = describeError(error);
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(status).json({ error: { message, status } });
}

export function errorMiddleware(err, req, res, _next) {
  errorResponse(res, err);
}
