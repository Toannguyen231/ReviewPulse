const KEEPALIVE_URL = 'https://reviewpulse-al3u.onrender.com/api/health';

export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, _env, ctx) {
    const ping = async () => {
      const started = Date.now();
      try {
        const response = await fetch(KEEPALIVE_URL, {
          method: 'GET',
          headers: { 'User-Agent': 'ReviewPulse-Keepalive/1.0' },
          redirect: 'error',
          signal: AbortSignal.timeout(25000),
        });
        await response.body?.cancel();
        console.log(
          JSON.stringify({
            event: 'render_keepalive',
            cron: controller.cron,
            status: response.status,
            ok: response.ok,
            ms: Date.now() - started,
          }),
        );
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'render_keepalive_error',
            cron: controller.cron,
            error: err instanceof Error ? err.name : 'unknown',
            ms: Date.now() - started,
          }),
        );
      }
    };
    ctx.waitUntil(ping());
  },
};
