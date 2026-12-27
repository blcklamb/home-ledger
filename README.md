# 집 마련 가계부

두 사람이 함께 쓰는 개인용 가계부입니다. 화면은 GitHub Pages, API는 Google Apps Script, 저장소는 Google 스프레드시트를 씁니다.

- 설정과 아이폰 시험: [docs/setup.md](docs/setup.md)
- 배포, 백업, 복구: [docs/operations.md](docs/operations.md)
- 로컬 확인: `npm run dev:api`와 `VITE_API_URL=http://127.0.0.1:8788 npm run dev`
- 검사: `npm test`, `npm run typecheck`

`main`에 올리면 검사 통과 후 웹 화면이 배포됩니다. 서버 코드는 자동으로 배포되지 않습니다.
