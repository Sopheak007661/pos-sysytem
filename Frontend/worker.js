export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/assets/')) {
      const response = await env.ASSETS.fetch(request);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();

      // Prevent SPA fallback (index.html, 200 text/html) from being served or cached as a static asset.
      if (response.status === 404 || contentType.includes('text/html')) {
        return new Response('Not Found', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      return response;
    }

    return env.ASSETS.fetch(request);
  },
};
