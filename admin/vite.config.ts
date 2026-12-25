import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// The first opening shows the dot in index.html before the stylesheet arrives.
const dotBeforeStyles = {
  name: 'dot-before-styles',
  apply: 'build' as const,
  transformIndexHtml: {
    order: 'post' as const,
    handler: (html: string) => {
      const links = html.match(/<link rel="stylesheet"[^>]*>/g) || []
      return links.reduce((page, link) => page.replace(link, ''), html).replace('</body>', () => `  ${links.join('')}\n  </body>`)
    },
  },
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), tailwindcss(), dotBeforeStyles],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    // Pre-bundle every Radix primitive up front so adding a shadcn component
    // never leaves the running dev server with an "Outdated Optimize Dep".
    optimizeDeps: {
      include: [
        '@radix-ui/react-alert-dialog',
        '@radix-ui/react-dialog',
        '@radix-ui/react-dropdown-menu',
        '@radix-ui/react-select',
        '@radix-ui/react-slot',
        '@radix-ui/react-tooltip',
        'sonner',
        'socket.io-client',
      ],
    },
    server: {
      // Must match ADMIN_PANEL_URL / CORS_ORIGINS in server/.env
      port: Number(env.PORT),
      strictPort: true,
    },
  }
})
