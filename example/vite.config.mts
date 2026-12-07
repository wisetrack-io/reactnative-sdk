import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Runs the example app in a browser with React Native for Web:
// `yarn example web`, then open http://localhost:5173.

const here = path.dirname(fileURLToPath(import.meta.url));
const fromExample = (name: string) => path.resolve(here, 'node_modules', name);

export default defineConfig(({ command }) => ({
  root: path.resolve(here, 'web'),
  build: { outDir: path.resolve(here, 'dist'), emptyOutDir: true },
  plugins: [react()],
  resolve: {
    // `.web.*` first, so the library picks its web module (`nativeModule.web.ts`).
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.js',
      '.tsx',
      '.ts',
      '.mjs',
      '.js',
      '.jsx',
      '.json',
    ],
    alias: [
      // Serve source for hot reload and use the published entry for production builds.
      {
        find: /^wisetrack-react-native$/,
        replacement: path.resolve(
          here,
          command === 'serve' ? '../src/index.tsx' : '../lib/module/index.js'
        ),
      },
      // One copy of each, shared by the app and the library source.
      { find: /^react-native$/, replacement: fromExample('react-native-web') },
      { find: /^react$/, replacement: fromExample('react') },
      {
        find: /^react\/jsx-runtime$/,
        replacement: fromExample('react/jsx-runtime.js'),
      },
      {
        find: /^react\/jsx-dev-runtime$/,
        replacement: fromExample('react/jsx-dev-runtime.js'),
      },
      { find: /^react-dom$/, replacement: fromExample('react-dom') },
      {
        find: /^react-dom\/client$/,
        replacement: fromExample('react-dom/client.js'),
      },
    ],
  },
  // The panel's web app version must use this host name (`localhost`).
  server: { host: 'localhost', port: 5173, strictPort: true },
}));
