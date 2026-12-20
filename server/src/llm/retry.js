// Retry policy for provider calls: exponential backoff on 429, 5xx, and
// network-class failures. The OpenAI SDK already retries connection-level
// errors; this layer retries the whole operation once the SDK gives up.
export async function withRetry(fn, { maxTries = 3, isRetryable = isRetryableError } = {}) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      attempt += 1;
      if (!isRetryable(error) || attempt >= maxTries) throw error;
      await sleep(600 * 2 ** (attempt - 1));
    }
  }
}

export function isRetryableError(error) {
  const status = Number(error?.status);
  if (status === 429) return true;
  if (status >= 500 && status < 600) return true;
  if (status >= 400 && status < 500) return false;

  const code = String(error?.code ?? error?.cause?.code ?? '').toUpperCase();
  if (['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', 'UND_ERR_SOCKET'].includes(code)) {
    return true;
  }

  const message = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`.toLowerCase();
  return message.includes('fetch failed')
    || message.includes('socket hang up')
    || message.includes('premature close')
    || message.includes('timeout');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
