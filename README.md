# 출시전검

제1회 소프트웨어융합대학 학술제 프로젝트. 웹앱을 출시하기 전에 소스 코드에서 개인정보의 수집·저장·외부 전송 단서를 찾아 파일과 줄 번호로 보여 줍니다. 이후 수정 프롬프트를 만들고, 수정한 코드를 기준 결과와 비교할 수 있습니다.

- [공개 웹앱 (Vercel, 최신 디자인)](https://chulsi-jeongeom.vercel.app/) · [이전 공개판](https://chulsi-jeongeom.supertoad1024.chatgpt.site/)
- [학술제 결과물 PDF](artifacts/출시전검_학술제_결과물.pdf)
- [오프라인 웹앱 HTML](artifacts/출시전검_웹앱.html)
- [개발 기록과 시연 결과](docs/개발기록.md)
- [최신 데스크톱 화면](docs/screenshots/desktop.png) · [최신 모바일 화면](docs/screenshots/mobile.png)

## 웹에서 실행

공개 웹앱에 접속하거나 오프라인 HTML을 브라우저로 엽니다. 소스를 수정하며 확인하려면 저장소 루트에서 아래 명령을 실행하고 브라우저에서 `http://localhost:8000`을 엽니다.

```sh
python -m http.server 8000 --directory dist
```

가상 일기 앱은 수정 전 **8개**, 수정 후 **6개**의 코드 단서를 보여 줍니다. 가상 외부 요약 호출을 제거하고 안내 파일을 추가하면 외부 전송 단서와 문서 확인 항목이 각각 하나씩 사라집니다. 입력한 코드는 브라우저에서 분석합니다.

결과 화면의 **점검 기록 저장**을 누르면 점검 날짜와 항목별 단서 수(수집·저장·외부 전송·문서 확인)만 Supabase `check_records` 테이블에 저장합니다. 코드, 파일명, 줄 번호는 보내지 않습니다. 브라우저의 공개 키로는 기록 추가만 할 수 있고 조회·수정·삭제는 막혀 있습니다. 테이블 정의는 [`supabase/migrations/`](supabase/migrations/)에 있습니다.

## 로컬 MCP와 테스트

Node.js 20 이상에서 저장소 루트부터 실행합니다.

```sh
npm ci --prefix mcp
node --test privacy.test.cjs ai-check.test.cjs
npm test --prefix mcp
```

설치 후 이 저장소 루트를 Claude Code에서 열면 `.mcp.json`의 `chulsi-jeongeom` 서버를 승인해 사용할 수 있습니다. 다른 MCP 클라이언트에서는 같은 루트를 작업 폴더로 지정하고 `node mcp/server.mjs --workspace .`를 표준 입출력 서버 명령으로 사용합니다. [Claude Code MCP 문서](https://code.claude.com/docs/en/mcp#option-3-add-a-local-stdio-server)

1. `scan_privacy`에 `mcp/demo/before`를 전달해 `baseline_id`를 받습니다.
2. 같은 MCP 세션에서 `compare_privacy`에 그 ID와 `mcp/demo/after`를 전달합니다.
3. 수집 4개와 저장 2개가 유지되고, 외부 전송과 문서 확인 단서가 이번 결과에서 각각 하나씩 줄어든 것을 확인합니다.

## 저장소 구성

| 경로 | 내용 |
| --- | --- |
| `dist/` | 공개 웹앱 소스와 브라우저용 점검 규칙 |
| `mcp/` | 로컬 MCP 서버, 가상 일기 앱의 수정 전후 코드, 통합 테스트 |
| `privacy.test.cjs` | 개인정보 흐름 분석과 비교 테스트 |
| `dist/api/ai-check.js` | AI 심층 점검 서버 함수 (버튼을 눌러 동의했을 때만 코드를 받아 분석, 저장 안 함) |
| `ai-check.test.cjs` | AI 응답 양식·근거 검증 테스트 |
| `artifacts/` | 학술제 PDF와 설치 없이 열 수 있는 웹앱 HTML |
| `docs/` | 개발 기록과 최신 웹앱 화면, PDF 생성 스크립트 |
| `supabase/` | 점검 기록 테이블과 접근 정책 SQL |
| `vercel.json` | Vercel 정적 배포 설정 (`dist/`) |
