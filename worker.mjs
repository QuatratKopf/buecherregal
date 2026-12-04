import isbn from './netlify/functions/isbn.mjs';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/isbn') return isbn(request);
    return env.ASSETS.fetch(request);
  },
};
