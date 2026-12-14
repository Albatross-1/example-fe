# Albatross 예시 서비스 프런트엔드

공식 [FastAPI 풀스택 템플릿](https://github.com/fastapi/full-stack-fastapi-template/tree/77e550a73bb49dd2967622c5ed11bf7a49603c93)의 React 앱입니다. Items 화면에서
실제 백엔드에 데이터를 등록하고 다시 조회할 수 있습니다. 원본 라이선스는 [LICENSE](LICENSE)에 있습니다.

## 로컬 실행

Node.js 24와 npm을 사용합니다. [example-be](https://github.com/Albatross-1/example-be)를
먼저 로컬 8000번 포트에서 실행한 다음 프런트엔드를 시작합니다.

```sh
npm ci
npm run dev
```

브라우저에서 `http://localhost:5173`을 엽니다. 가입하거나 백엔드에서 초기화한
계정으로 로그인한 뒤 **Items → Add Item**으로 데이터를 등록합니다.
Vite는 `/api/*`를 `http://127.0.0.1:8000`으로 전달합니다.
로컬 백엔드 포트가 다르면 Vite 실행 환경에 `API_PROXY_TARGET`을 설정합니다.
API가 별도 사이트에 있다면 `.env.example`을 복사해 `VITE_API_URL`에 그 주소를 지정합니다.

## 배포

PR을 `main`에 병합하면 GitHub Actions가 Web 빌드를 검증하고 공개 릴리스에 `example-web.tar.gz`를 올립니다.
Albatross 관리 화면에서 해당 VPC의 Web 자동 배포를 켜면 관리 VM이 이 파일을 받아 가동 중인 Web 서버에 적용합니다.
AWS 인증과 SSH 키는 팀원 각자의 관리 VM에 둡니다.

`npm run build`로 만든 `dist/`를 Nginx에서 제공합니다. React 경로의
새로고침이 동작하도록 Nginx의 `location /`에
`try_files $uri $uri/ /index.html;`을 설정합니다.
같은 호스트명을 쓰는 팀 구성에서는 ALB가 `/api/*`를 FastAPI로 전달합니다.

## Items 브라우저 테스트

전용 테스트 PostgreSQL에 연결한 백엔드를 개발 모드로 실행합니다. 프런트엔드
테스트 환경에 초기화된 `FIRST_SUPERUSER`와 `FIRST_SUPERUSER_PASSWORD`를 제공합니다.

```sh
npx playwright install chromium
npm test -- tests/items.spec.ts --project=chromium
```

OpenAPI 계약이 바뀌면 백엔드의 `/api/v1/openapi.json`을 이 폴더에
`openapi.json`으로 저장하고 `npm run generate-client`를 실행합니다.
