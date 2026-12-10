// Cloudflare Workers 用の入口。/api/* は Durable Object「Store」に送り、それ以外は public/ の静的ファイルを返す。
// スタッフ用PINは Cloudflare の Secret「STAFF_PIN」に登録する。
import { createApi } from './api.mjs';
import { GameStore } from './store.mjs';

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      // 全員の記録とPINの失敗回数を1か所で扱うため、Durable Object は1つ(名前 main)だけ使う
      const stub = env.STORE.get(env.STORE.idFromName('main'));
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

// 参加者の記録を SQLite に保存する Durable Object
export class Store {
  constructor(state, env) {
    this.env = env;
    const sql = state.storage.sql;
    this.store = new GameStore((query, ...params) => sql.exec(query, ...params).toArray());
    this.handleApi = createApi();
  }

  async fetch(request) {
    const response = await this.handleApi(request, {
      staffPin: this.env.STAFF_PIN,
      ip: request.headers.get('CF-Connecting-IP') ?? 'unknown',
      store: this.store,
    });
    return response ?? new Response(null, { status: 404 });
  }
}
