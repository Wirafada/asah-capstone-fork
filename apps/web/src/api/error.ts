import axios from 'axios';

export interface ApiFailure {
  code: string | null;
  message: string;
  fields: Record<string, string>;
}

export function describeApiError(error: unknown): ApiFailure {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (!status) {
      return {
        code: null,
        message:
          'Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.',
        fields: {},
      };
    }

    const failure = error.response?.data?.error;
    const fields: Record<string, string> = {};
    if (Array.isArray(failure?.details)) {
      for (const detail of failure.details) {
        if (
          typeof detail.path === 'string' &&
          typeof detail.message === 'string'
        ) {
          fields[detail.path.replace(/^(body|query|params)\./, '')] =
            detail.message;
        }
      }
    }

    const bodyError = fields.body;
    if (bodyError) {
      delete fields.body;
    }

    return {
      code: typeof failure?.code === 'string' ? failure.code : null,
      message:
        bodyError ??
        (typeof failure?.message === 'string'
          ? failure.message
          : 'Permintaan tidak berhasil. Silakan coba lagi.'),
      fields,
    };
  }

  return {
    code: null,
    message: 'Permintaan tidak berhasil. Silakan coba lagi.',
    fields: {},
  };
}
