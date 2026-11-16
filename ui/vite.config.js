import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // Bake every VITE_* value into an explicit object. Relying on a dynamic
  // `import.meta.env[name]` lookup does not survive production builds, and the
  // Docker image needs a reliable build-time fallback behind its runtime config.
  const env = loadEnv(mode, process.cwd(), 'VITE_')

  return {
    plugins: [react()],
    define: {
      __NIROOSET_BUILD_ENV__: JSON.stringify(env)
    },
    server: {
      port: 3000,
      // Opening a browser is useful locally but meaningless inside a container,
      // where VITE_OPEN=false is set by the docker dev target.
      open: process.env.VITE_OPEN !== 'false'
    }
  }
})
