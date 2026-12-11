# 정확도 측정 결과

측정일 2026-12-11 · 대상 https://chulsi-jeongeom.vercel.app/api/ai-check · 모델 gpt-5-mini · AI 점검은 회차마다 3번 반복

정답은 실행 전에 `answers/<예제>.json`으로 고정했습니다. 단계·항목·파일·줄이 모두 같아야 맞은 것으로 셉니다.

## 회차별 요약

| 회차 | 조건 | 정답 수 | 규칙 정밀도 | 규칙 재현율 | AI 정밀도 (평균, 범위) | AI 재현율 (평균, 범위) |
| --- | --- | ---: | ---: | ---: | --- | --- |
| 1차 | 처음 프롬프트 · 예제 8개 | 47 | 83% (19/23) | 40% (19/47) | 92% (90%~92%) | 99% (98%~100%) |
| 2차 | 과탐지 보정 후 · 예제 10개 (새 예제 2개 포함) | 62 | 80% (20/25) | 32% (20/62) | 98% (96%~100%) | 92% (87%~95%) |
| 3차 (최종) | 폼 입력 누락 보정, 추론 수준 상향 · 예제 10개 | 62 | 80% (20/25) | 32% (20/62) | 94% (92%~97%) | 99% (98%~100%) |

## 예제별 결과 (3차 (최종))

| 예제 | 정답 | 규칙: 맞음/찾음 | AI: 맞음/찾음 (1회 · 2회 · 3회) |
| --- | ---: | ---: | --- |
| `chat-sdk` | 5 | 1/2 | 5/5 · 5/5 · 5/5 |
| `contact-plain` | 9 | 9/10 | 9/9 · 9/9 · 9/9 |
| `customer-prisma` | 6 | 0/0 | 6/6 · 6/6 · 5/5 |
| `diary` | 7 | 7/7 | 7/7 · 7/7 · 7/7 |
| `no-personal-data` | 0 | 0/1 | 0/0 · 0/0 · 0/0 |
| `order-checkout` | 9 | 0/1 | 9/9 · 9/9 · 9/9 |
| `profile-client` | 4 | 2/2 | 4/4 · 4/4 · 4/4 |
| `reserve-python` | 6 | 0/1 | 6/6 · 6/6 · 6/6 |
| `signup-alias` | 10 | 0/0 | 10/10 · 10/10 · 10/13 |
| `student-sql` | 6 | 1/1 | 6/10 · 6/8 · 6/8 |

## AI 점검이 틀린 곳 (최종 회차)

- `customer-prisma` 3회: 미탐지 collection · 주소 · app/api/customer/route.ts · 4
- `signup-alias` 3회: 과탐지 storage · 이름 · api/signup.js · 6
- `signup-alias` 3회: 과탐지 storage · 자유 입력 · api/signup.js · 6
- `signup-alias` 3회: 과탐지 storage · 전화번호 · api/signup.js · 6
- `student-sql` 1회: 과탐지 collection · 식별번호 · import.js · 3
- `student-sql` 1회: 과탐지 collection · 전화번호 · import.js · 3
- `student-sql` 1회: 과탐지 collection · 식별번호 · import.js · 5
- `student-sql` 1회: 과탐지 collection · 전화번호 · import.js · 5
- `student-sql` 2회: 과탐지 collection · 식별번호 · import.js · 3
- `student-sql` 2회: 과탐지 collection · 전화번호 · import.js · 3
- `student-sql` 3회: 과탐지 collection · 식별번호 · import.js · 3
- `student-sql` 3회: 과탐지 collection · 전화번호 · import.js · 3

다시 재려면 `node docs/examples/measure.cjs 3` 후 `node docs/examples/report.cjs`를 실행합니다. 실제 AI 호출이 일어납니다.
