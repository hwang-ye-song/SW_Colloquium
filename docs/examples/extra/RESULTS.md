# 추가 점검 측정 (2026.12.12.)

추가 점검은 **유료 기능(로그인 사용자 전용)** 으로 계획한 두 가지입니다. 학술제 데모에서는 무료로 열어 둡니다.

1. **서버 비밀 키 노출**: 브라우저로 가는 코드에 실린 키, 또는 코드에 직접 적힌 키
2. **로그인 없이 고객 정보 조회**: 로그인 확인 없이 고객 정보를 읽는 GET 경로, RLS가 없거나 누구나 읽게 둔 Supabase 테이블, 누구나 읽게 둔 Firebase 규칙

두 점검 모두 규칙 기반이라 브라우저 안에서 돌고 **AI 호출은 0회**입니다. 측정 스크립트: [measure.cjs](measure.cjs) · 결과: [results.json](results.json)

```sh
node docs/examples/extra/measure.cjs [실제 프로젝트 폴더 …]
```

## 1. 정답을 먼저 정한 가상 사례 35개

| | 사례 수 | 결과 |
| --- | ---: | --- |
| 단서가 있어야 하는 사례 (키 13 · 열린 조회 7) | 20 | 20개 모두 찾음 |
| 단서가 없어야 하는 사례 (anon·publishable·Stripe pk_ 키, 자리표시 키, 서버 환경변수, 로컬 DB 주소, 테스트 파일, 로그인 확인한 경로, 전역 `router.use(auth)`, 개인정보 없는 상품 목록, `@login_required`, RLS+본인 행 정책, Supabase가 아닌 Postgres, 로그인 필요한 Firestore 규칙) | 15 | 잘못 잡은 단서 0개 |

이 사례는 규칙을 만든 사람이 같이 썼습니다. 그래서 "규칙이 의도대로 동작한다"는 확인일 뿐 정확도의 근거로는 약합니다. 아래 실제 프로젝트 측정이 더 중요합니다.

## 2. 실제 공개 프로젝트 3개

| 프로젝트 | 구조 | 커밋 | 파일 | 원본에서 잡은 단서 |
| --- | --- | --- | ---: | ---: |
| hagopj13/node-express-boilerplate | Express + MongoDB, route → controller 분리 | 179ae84 | 52 | 0 |
| miguelgrinberg/microblog | Flask, `@login_required` · `@token_auth.login_required` | a975ef6 | 52 | 0 |
| vercel/nextjs-subscription-payments | Next.js + Supabase(RLS) + Stripe | bdd0813 | 63 | 0 |

세 프로젝트 모두 보호가 제대로 돼 있어, 원본에서는 **잘못 잡은 단서가 0개**여야 맞습니다. 그대로 0개였습니다. 이 저장소(출시전검) 자체도 0개입니다. 웹앱에 있는 Supabase `sb_publishable_` 키는 공개용이라 세지 않습니다. 단, 측정 스크립트와 테스트의 가짜 키는 사례이므로 제외하고 봤습니다.

### 보호를 일부러 지운 사본

원본이 0개인 것만으로는 "아무것도 못 잡는" 규칙과 구별되지 않습니다. 그래서 같은 3개에서 로그인 확인과 RLS만 지운 사본을 만들어 다시 점검했습니다.

| 사본 | 지운 것 | 잡은 단서 |
| --- | --- | --- |
| node-express-boilerplate | `user.route.js`의 `auth('getUsers')` · `auth('manageUsers')` | GET `/` · GET `/:userId` **2곳** (사용자 목록·상세. route와 DB 조회가 다른 파일이라 처리 함수 이름 `getUsers`로 판단) |
| microblog | `main/routes.py` · `api/users.py`의 로그인 데코레이터 15개 | 남의 사용자 정보를 읽는 GET 경로 **6곳** |
| nextjs-subscription-payments | `enable row level security` 줄 전부 | 개인정보 칸(full_name)이 있는 `users` 테이블 **1개** (schema.sql과 마이그레이션 두 파일에서 각각 표시) |

microblog에서 로그인 데코레이터를 지웠지만 세지 않은 GET 경로가 8곳 있습니다. 모두 `current_user`로 **로그인한 본인 정보만** 다루는 경로라, 로그인하지 않으면 남의 정보가 아니라 오류가 납니다. 이번 점검의 질문("로그인 없이 **고객** 정보를 볼 수 있나")과 다르므로 세지 않는 것이 맞다고 봤습니다. `current_user`라는 이름이 보이면 로그인 확인이 있다고 보는 규칙이기 때문입니다.

subscription-payments의 `customers`·`subscriptions` 테이블은 RLS를 지워도 개인정보 칸(이메일·전화·주소·이름 등)이 없어 세지 않았습니다. 결제 고객 ID만 있는 테이블도 민감할 수 있다는 점은 한계입니다.

## 한계 (화면의 ‘이 점검이 보지 못하는 것’과 같습니다)

- 코드만 읽습니다. 배포된 서버에 실제 요청을 보내 확인하지 않습니다.
- 미들웨어·API 게이트웨이·Supabase 대시보드에서 켠 보호는 코드 밖이라 보지 못합니다. 그래서 경로 단서는 ‘확인 필요’로 표시합니다. Next.js `middleware` 파일에 로그인 확인 코드가 있으면 카드에 그 사실을 덧붙입니다.
- 로그인은 했지만 남의 정보를 보는 문제(본인 확인·권한)는 범위 밖입니다.
- 비밀 키는 알려진 형식과 이름 규칙으로만 찾습니다. `.env` 파일은 업로드에서 제외하고, 공개용으로 만든 키(Supabase publishable·anon, Stripe `pk_`, Google 브라우저 키)는 세지 않습니다. 테스트 폴더와 `*.test.*` 파일은 가짜 키가 많아 건너뜁니다.
- 지원 범위: Express 계열, Next.js·SvelteKit 라우트, Flask·FastAPI, Supabase SQL 마이그레이션, Firebase 보안 규칙. 그 밖의 프레임워크는 0개가 나와도 안전하다는 뜻이 아닙니다.
