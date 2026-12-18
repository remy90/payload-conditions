import type { NextConfig } from 'next'

// A static export has no server, so no admin, no API and no database.
const config: NextConfig = {
  output: 'export',
  distDir: 'out',
  trailingSlash: true,
  turbopack: { root: new URL('..', import.meta.url).pathname },
}
export default config
