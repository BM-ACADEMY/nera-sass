import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// The first opening shows the dot in index.html before the stylesheet arrives.
const dotBeforeStyles = {
  name: 'dot-before-styles',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => {
      const links = html.match(/<link rel="stylesheet"[^>]*>/g) || []
      return links.reduce((page, link) => page.replace(link, ''), html).replace('</body>', () => `  ${links.join('')}\n  </body>`)
    },
  },
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Dev proxy goes to the same backend the app calls (VITE_API_URL)
  const apiTarget = new URL(env.VITE_API_URL).origin

  return {
    plugins: [react(), tailwindcss(), dotBeforeStyles],
    resolve: {
      // The legal text is shared from ../landingpage (React 18 there); always use this app's React.
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    optimizeDeps: {
      include: [
        '@radix-ui/react-alert-dialog',
        '@radix-ui/react-dialog',
        '@radix-ui/react-dropdown-menu',
        '@radix-ui/react-select',
        '@radix-ui/react-slot',
        '@radix-ui/react-tooltip',
      ],
    },
    server: {
      // Must match CORS_ORIGINS in server/.env
      port: Number(env.PORT),
      strictPort: true,
      proxy: {
        // Forward all /api/* requests to the local Express backend
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        // Forward webhook routes too
        '/webhook': {
          target: apiTarget,
          changeOrigin: true,
        },
        // Socket.io — must proxy both HTTP polling and WebSocket upgrade
        '/socket.io': {
          target: apiTarget,
          changeOrigin: true,
          ws: true,  // enable WebSocket proxying
        },
        // Forward local static file uploads
        '/uploads': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
