import type { ApiErrorBody } from '@jotia/shared';
import { ApiError } from './api';

// Sends a file (FormData) and reports the progress. `fetch` cannot tell how much of an UPLOAD is
// already sent, so we use XMLHttpRequest here. The answer and the errors follow the same contract as
// api(): the parsed JSON on success, an ApiError (code, fields, details) on failure, ApiError
// 'NETWORK' when the server cannot be reached. Reused by listing photos (F05) and chat files (F09).
//
//   const user = await uploadWithProgress<CurrentUserDto>('/users/me/avatar', form, {
//     method: 'PUT',
//     onProgress: (percent) => setProgress(percent),
//   });
interface UploadOptions {
  method?: 'POST' | 'PUT' | 'PATCH';
  onProgress?: (percent: number) => void; // 0..100
  signal?: AbortSignal;
}

export function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  { method = 'POST', onProgress, signal }: UploadOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, `/api${path}`);
    request.withCredentials = false; // same origin: the session cookie is sent anyway
    // No Content-Type header: the browser adds "multipart/form-data; boundary=…" itself.

    request.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    request.onload = () => {
      if (request.status === 204) return resolve(undefined as T);
      let data: unknown = null;
      try {
        data = JSON.parse(request.responseText);
      } catch {
        // not JSON: handled below
      }
      if (request.status >= 200 && request.status < 300) return resolve(data as T);
      const error = (data as ApiErrorBody | null)?.error;
      reject(
        new ApiError(
          request.status,
          error?.code ?? 'INTERNAL_ERROR',
          error?.fields,
          error?.details,
        ),
      );
    };
    request.onerror = () => reject(new ApiError(0, 'NETWORK'));
    request.ontimeout = () => reject(new ApiError(0, 'NETWORK'));
    request.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));

    if (signal) {
      if (signal.aborted) return reject(new DOMException('Upload cancelled', 'AbortError'));
      signal.addEventListener('abort', () => request.abort(), { once: true });
    }
    request.send(formData);
  });
}
