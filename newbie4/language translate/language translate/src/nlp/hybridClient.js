const failure = (message, code, status) => Object.assign(new Error(message), { code, status });

// A tunnel/proxy can return HTML instead of API JSON. Preserve its HTTP status.
export async function requestHybridApi(path, { method = 'GET', body, signal, timeoutMs = 35000, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetchImpl(`/api/hybrid/${path}`, {
      method, signal: controller.signal, cache: 'no-store',
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    });
    let result;
    try { result = await response.json(); }
    catch {
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      throw failure(`Máy chủ hoặc đường truyền trả phản hồi không hợp lệ (HTTP ${response.status}). Hãy thử lại hoặc chọn Cục bộ.`, 'INVALID_RESPONSE', response.status);
    }
    if (!response.ok) throw failure(result?.error || `Yêu cầu Hybrid thất bại (HTTP ${response.status}).`, result?.code || 'SERVER', response.status);
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw failure('Phản hồi Hybrid không hợp lệ. Hãy thử lại hoặc chọn Cục bộ.', 'INVALID_RESPONSE', response.status);
    return result;
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (timedOut) throw failure('Kết nối Hybrid quá thời gian chờ. Hãy thử lại hoặc chọn Cục bộ.', 'TIMEOUT');
    if (error.code) throw error;
    throw failure('Không liên lạc được máy chủ Hybrid. Kiểm tra mạng hoặc chọn Cục bộ.', 'NETWORK');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function requestHybridGloss(text, sourceLanguage, targetSign = 'asl', options = {}) {
  const result = await requestHybridApi('gloss', {
    ...options, method: 'POST', body: { text, sourceLanguage, targetSign: targetSign || 'asl' }
  });
  if (!Array.isArray(result.tokens) || !result.tokens.length) throw failure('Không nhận được ký hiệu để phát.', 'INVALID_RESPONSE');
  return result;
}
