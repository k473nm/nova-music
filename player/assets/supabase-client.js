// NOVA Supabase client bootstrap.
// Requires supabase-config.js and the Supabase v2 CDN script to be loaded first.
(() => {
  const config = window.NOVA_SUPABASE_CONFIG;

  if (!config?.url || !config?.publishableKey || !window.supabase?.createClient) {
    window.NOVA_BACKEND = {
      ready: false,
      reason: "missing-project-config"
    };
    return;
  }

  window.NOVA_BACKEND = {
    ready: true,
    client: window.supabase.createClient(config.url, config.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  };
})();
