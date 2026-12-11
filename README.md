# 출시전검

제1회 소프트웨어융합대학 학술제 프로젝트입니다. 웹앱을 출시하기 전에 **내 코드가 어떤 개인정보를 받고(수집), 어디에 남기고(저장), 어디로 보내는지(외부 전송)** 를 파일과 줄 번호로 보여 줍니다. 결과에서 수정 프롬프트를 만들고, 고친 코드를 다시 점검해 무엇이 달라졌는지 비교합니다.

- **공개 웹앱**: https://chulsi-jeongeom.vercel.app/ (로그인 없이 열립니다) · [이전 공개판](https://chulsi-jeongeom.supertoad1024.chatgpt.site/)
- [학술제 결과물 PDF](artifacts/출시전검_학술제_결과물.pdf) (5쪽)
- [개발 기록과 검증 결과](docs/개발기록.md) · [학술제 노션 원고](docs/노션_원고.md)
- 화면: [데스크톱](docs/screenshots/desktop.png) · [모바일](docs/screenshots/mobile.png) · [AI 심층 점검 결과](docs/screenshots/ai-check.png)

## 1분 시연

1. 공개 웹앱에서 **가상 일기 앱 시연**을 누릅니다. 수집 4 · 저장 2 · 외부 전송 1 · 문서 확인 1, 합계 8개 단서가 나옵니다.
2. **외부 전송** 필터를 누르면 일기 내용만 `model.example`로 나가는 줄(`src/diary-handler.js` 3줄)을 볼 수 있습니다.
3. **수정 후**를 누르면 6개로 줄고, ‘기준과 비교’에 새 단서 0 · 안 보인 단서 2 · 변화 없음 6이 표시됩니다.
4. **AI 심층 점검**을 누르고 동의하면 AI가 같은 코드를 읽고 같은 양식으로 답합니다.
5. `docs/examples/signup-alias` 폴더를 선택해 점검하면 규칙 점검은 0개, AI 심층 점검은 10개를 찾습니다.

## 두 가지 점검

| | 규칙 점검 (기본) | AI 심층 점검 (선택) |
| --- | --- | --- |
| 실행 위치 | 브라우저 탭 안 | 서버 함수 → AI 모델 |
| 코드 전송 | 없음 | 버튼을 누르고 동의했을 때만, 저장 안 함 |
| 잘하는 것 | 빠르고 매번 같은 결과, 수정 전후 비교 | 변수명이 바뀌거나 파일이 나뉜 흐름 추적 |
| 결과 양식 | 단계 · 항목 · 파일 · 줄 · 확인 질문 | 단계 · 항목 · 파일 · 줄 · 인용 코드 · 확신도 · 이유 · 조치 |
| 안전장치 | 환경파일·의존성 폴더 제외, 크기 제한 | 인용 코드가 실제 파일에 없으면 폐기, 줄 번호 교정, 요청 수 제한 |

### 정확도 측정 (2026.12.11. 공개 사이트)

정답 62개를 먼저 고정한 가상 예제 10개로 쟀습니다. 단계·항목·파일·줄이 모두 같아야 맞은 것으로 셉니다.

| | 정밀도 | 재현율 |
| --- | ---: | ---: |
| 규칙 점검 | 80% | 32% |
| AI 심층 점검 (3회 반복 평균, 범위) | 94% (92~97%) | 99% (98~100%) |

- 규칙 점검은 이름이 드러난 코드에서는 정답을 모두 찾고, 이름을 바꾼 코드에서는 거의 찾지 못합니다.
- 예제 8개는 프롬프트를 고치는 데 쓰였고, 고친 뒤 새로 만든 예제는 2개입니다.

### 실제 공개 프로젝트 측정

프롬프트 보정에 쓰지 않은 실제 공개 프로젝트 2개(Express API, Flask 블로그 · 파일 23개)에서, 미리 정한 "꼭 찾아야 할 사실" 17개를 기준으로 쟀습니다.

| | 꼭 찾아야 할 사실 중 찾은 비율 | 찾은 단서 중 정답표에 해당 | 걸린 시간 |
| --- | ---: | ---: | ---: |
| 규칙 점검 | 12% (2/17) | 83% | 즉시 |
| AI 심층 점검 (3회 합계) | 98% (50/51) | 87% | 61~88초 |

실제 코드에서는 AI가 내부 사용자 번호를 개인 식별번호로 세는 등 **과하게 세는 쪽**이 약점입니다. 자세히: [docs/examples/real/RESULTS.md](docs/examples/real/RESULTS.md)
- 회차별 결과와 틀린 사례: [docs/examples/RESULTS.md](docs/examples/RESULTS.md) · 예제와 정답: [docs/examples/](docs/examples/)

## 구조

```
브라우저 (dist/)
 ├─ index.html · styles.css   화면
 ├─ app.js                    입력 정리, 결과 표시, 비교, 프롬프트, 기록 저장, AI 점검 요청
 └─ privacy.js                규칙 분석기 (웹과 MCP가 같이 씀)
        │
        ├─ ‘점검 기록 저장’ ─▶ Supabase check_records (날짜와 단계별 개수만)
        └─ ‘AI 심층 점검’  ─▶ dist/api/ai-check.js (Vercel Function) ─▶ AI 모델
                               └ 응답을 양식·근거 검증 후 반환, 코드 저장·로그 없음
로컬 MCP (mcp/)               개발 도구에서 scan_privacy · compare_privacy 호출
```

- **점검 기록 저장**: 점검 날짜와 수집·저장·외부 전송·문서 확인 개수만 저장합니다. 코드, 파일명, 줄 번호는 보내지 않습니다. 브라우저의 공개 키로는 추가만 되고 조회·수정·삭제는 막혀 있습니다. ([테이블 정의](supabase/migrations/))
- **AI 심층 점검**: 파일 20개·6만 자까지, IP당 분당 5회·하루 40회. Vercel 환경변수 `AI_GATEWAY_API_KEY`(또는 `OPENAI_API_KEY`)를 씁니다. 키가 `sk-`로 시작하면 OpenAI에 직접, 아니면 Vercel AI Gateway로 보냅니다. 모델은 `AI_CHECK_MODEL`로 바꿀 수 있고 기본값은 `gpt-5-mini`(추론 수준 medium)이고 응답에 30초~1분 반이 걸립니다.

## 직접 실행

```sh
python -m http.server 8000 --directory dist   # http://localhost:8000
```

로컬에서는 규칙 점검, 비교, 프롬프트, 리포트가 동작합니다. AI 심층 점검은 Vercel에 배포된 환경에서 동작합니다.

## 테스트

Node.js 20 이상에서 저장소 루트부터 실행합니다.

```sh
node --test privacy.test.cjs ai-check.test.cjs   # 19개: 규칙 분석 7 + AI 응답 검증 12
npm ci --prefix mcp && npm test --prefix mcp     # 2개: MCP 연결과 비교
```

## 로컬 MCP

저장소 루트를 Claude Code에서 열면 `.mcp.json`의 `chulsi-jeongeom` 서버를 승인해 쓸 수 있습니다. 다른 MCP 클라이언트에서는 `node mcp/server.mjs --workspace .`를 표준 입출력 서버 명령으로 등록합니다. ([Claude Code MCP 문서](https://code.claude.com/docs/en/mcp#option-3-add-a-local-stdio-server))

1. `scan_privacy`에 `mcp/demo/before`를 전달해 `baseline_id`를 받습니다.
2. 같은 세션에서 `compare_privacy`에 그 ID와 `mcp/demo/after`를 전달합니다.
3. 수집 4개와 저장 2개가 유지되고 외부 전송과 문서 확인이 하나씩 줄어든 것을 확인합니다.

## 저장소 구성

| 경로 | 내용 |
| --- | --- |
| `dist/` | 공개 웹앱 (Vercel 배포 루트) |
| `dist/privacy.js` | 규칙 분석기 |
| `dist/api/ai-check.js` | AI 심층 점검 서버 함수와 프롬프트 |
| `privacy.test.cjs` · `ai-check.test.cjs` | 자동 테스트 |
| `mcp/` | 로컬 MCP 서버, 가상 일기 앱 수정 전후 코드, 통합 테스트 |
| `supabase/` | 점검 기록 테이블과 접근 정책 SQL |
| `docs/개발기록.md` | 날짜별 개발 기록과 검증 결과 |
| `docs/노션_원고.md` | 학술제 노션 페이지에 옮길 원고 |
| `docs/examples/` | 정답을 표시한 가상 예제 10개, 측정 스크립트, 회차별 결과 |
| `docs/examples/real/` | 실제 공개 프로젝트 2개의 정답표·측정 스크립트·결과 (코드는 커밋에서 내려받음) |
| `docs/pdf/` · `docs/screenshots/` | PDF 생성 스크립트와 화면 캡처 |
| `artifacts/` | 학술제 PDF, 오프라인 HTML (12월 10일 판, 규칙 점검만) |

## 한계

- 규칙 점검은 대표적인 코드 패턴만 찾습니다. 동적으로 조립한 주소, 환경변수, 여러 서버를 거치는 흐름은 사람이 확인해야 합니다.
- AI 심층 점검은 같은 코드에서도 실행마다 한두 개가 달라질 수 있고, 이유와 조치 문장은 매번 표현이 다릅니다. 놓치거나 과하게 잡을 수 있어 출시 전 직접 확인이 필요합니다.
- 단서 수가 줄었다고 운영상의 문제가 해결됐다는 뜻은 아닙니다. 실제 처리 위치, 보관 설정, 처리방침과의 일치는 별도로 확인합니다.
