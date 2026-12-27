import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  // GitHub Pages의 /저장소이름/ 아래에서도 파일을 찾도록 상대 경로를 쓴다.
  base: './',
  envDir: '..',
  build: { outDir: '../dist/web', emptyOutDir: true },
  test: { root: '.', include: ['tests/**/*.test.ts'] },
});
