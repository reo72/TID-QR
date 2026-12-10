// Cloudflare Workers 用の入口。/api/* だけここで処理し、それ以外は public/ の静的ファイルを返す。
// スタッフ用PINは Cloudflare の Secret「STAFF_PIN」に登録する。
import { createApi } from './api.mjs';

const handleApi = createApi();

export default {
  async fetch(request, env) {
    const response = await handleApi(request, {
      staffPin: env.STAFF_PIN,
      ip: request.headers.get('CF-Connecting-IP') ?? 'unknown',
    });
    return response ?? env.ASSETS.fetch(request);
  },
};
