import { defineConfig, loadEnv } from 'vite'
import type { Connect, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'









const CITY_IDS = ['nancy', 'lyon', 'saint-etienne', 'clermont', 'negreville'];

const SITE_FILES: Record<string, string> = {
  'robots.txt': 'text/plain; charset=utf-8',
  'sitemap.xml': 'application/xml; charset=utf-8',
  'llms.txt': 'text/plain; charset=utf-8',
};

function siteHtml(): Plugin {
  let site = 'grenoble';
  return {
    name: 'grelines-site-html',
    configResolved(config) {
      site = CITY_IDS.includes(config.env.VITE_SITE) ? config.env.VITE_SITE : 'grenoble';
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return site === 'grenoble' ? html : readFileSync(`site/${site}/index.html`, 'utf8');
      },
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = (req.url ?? '').split('?')[0].slice(1);
        if (site === 'grenoble' || !SITE_FILES[file]) return next();
        res.setHeader('content-type', SITE_FILES[file]);
        res.end(readFileSync(`site/${site}/${file}`, 'utf8'));
      });
    },
    writeBundle(options) {
      if (site === 'grenoble' || !options.dir) return;
      for (const file of Object.keys(SITE_FILES)) copyFileSync(`site/${site}/${file}`, join(options.dir, file));
    },
  };
}

type ServerlessModule = { default: (...args: Parameters<Connect.SimpleHandleFunction>) => unknown };

function serverlessFunctions(): Plugin {
  const install = (middlewares: Connect.Server, mode: string, load: (file: string) => Promise<unknown>) => {
    const serve = (route: string, file: string, keys: string[]) => {
      middlewares.use(route, async (req, res) => {
        try {
          for (const key of keys) delete process.env[key];
          const env = loadEnv(mode, process.cwd(), '');
          for (const key of keys) {
            if (env[key]) process.env[key] = env[key];
          }

          const module = await load(file) as ServerlessModule;
          await module.default(req, res);
        } catch (error) {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: 'Fonction en échec', detail: String(error) }));
        }
      });
    };

    serve('/api/tcl', '/api/tcl.js', ['GRANDLYON_USERNAME', 'GRANDLYON_PASSWORD']);
    serve('/api/uber', '/api/uber.js', ['UBER_API_TOKEN', 'UBER_AUTH_SCHEME']);
    serve('/api/stan', '/api/stan.js', []);
    serve('/api/bustracker', '/api/bustracker.js', []);
    serve('/api/gtfsrt', '/api/gtfsrt.js', []);
    serve('/api/where', '/api/where.js', []);
    serve('/api/pdf', '/api/pdf.js', []);
    serve('/api/sncf', '/api/sncf.js', ['SNCF_API_KEY']);
    serve('/api/oura-card', '/api/oura-card.js', ['SUPABASE_URL', 'VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
  };

  return {
    name: 'grelines-serverless-dev',
    configureServer(server) {
      install(server.middlewares, server.config.mode, file => server.ssrLoadModule(file));
    },
    // vite preview: the production build, with the same functions
    configurePreviewServer(server) {
      install(server.middlewares, server.config.mode, file => import(pathToFileURL(resolve(`.${file}`)).href));
    },
  };
}


export default defineConfig(({ mode }) => {
  // vite --mode nancy builds the nancy site
  if (CITY_IDS.includes(mode) && !process.env.VITE_SITE) process.env.VITE_SITE = mode;
  return {
  plugins: [react(), serverlessFunctions(), siteHtml()],
  build: {
    manifest: 'asset-manifest.json',
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return;
          if (/node_modules\/(react|react-dom|scheduler)/.test(id)) return 'react';
          if (id.includes('node_modules/framer-motion')) return 'motion';
          return;
        },
      },
    },


    chunkSizeWarningLimit: 1200,
  },
  server: {
    proxy: {
      '/api': {
        target: 'https://data.mobilites-m.fr',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '/api'),
        configure: (proxy, _options) => {
          proxy.on('proxyReq', (proxyReq, _req, _res) => {
            proxyReq.setHeader('origin', 'mon_appli');
          });
        }
      }
    }
  }
}
})
