# BusNow

서울 시내버스 실시간 위치·도착 정보 앱 — **React Native(Expo)·TypeScript** 앱과 **FastAPI** 서버.

*A Seoul city-bus app: live bus positions on a route diagram, stop arrival boards and arrival alerts. React Native (Expo SDK 58) + TypeScript client, FastAPI server on Cloud Run, Seoul open data.*

| 노선 검색 | 노선 상세 — 실시간 버스 | 정류장 검색 탭 | 홈 — 최근 본 노선 |
|---|---|---|---|
| <img src="docs/screenshots/01-route-search.jpg" width="200" alt="노선번호 600 검색 결과 목록"> | <img src="docs/screenshots/02-route-live.jpg" width="200" alt="600번 노선 상세: 정류장 목록 위에 정차 중·이동 중 버스와 혼잡도·저상 표시"> | <img src="docs/screenshots/03-stop-search.jpg" width="200" alt="정류장 탭: 이름 또는 5자리 번호 검색, 최근 본 정류장 영등포역"> | <img src="docs/screenshots/04-home-recent.jpg" width="200" alt="노선 탭 홈: 즐겨찾는 노선과 최근 본 노선 600"> |

<sub>Android 실기기, 실데이터(live) 모드 화면.</sub>

## 주요 기능

- **노선·정류장 검색** — 노선번호, 정류장 이름, 5자리 정류장 번호(ARS). `노선 | 정류장` 탭, 탭을 잘못 고른 입력에는 교차 안내
- **노선 상세** — 정류장 목록 위에 실시간 버스 위치(15초 갱신), 혼잡도·저상·막차 표시, 회차 정류장
- **간이 노선도** — 노선 경로·정류장·버스 좌표를 SVG로 투영(지도 키 없이 동작, 렌더러 교체형 구조)
- **정류장 도착 현황판** — 그 정류장에 서는 모든 노선의 첫·둘째 도착. 노선별 부분 실패 허용, 고정 정렬
- **도착 알림** — 정류장 도착 N분 전 알림(서버 판정 + 기기 로컬 알림), 알림 탭 시 해당 화면으로 이동
- **즐겨찾기·최근** — 노선·정류장 각각
- **4개 언어** — 한국어·English·日本語·中文, 단말 언어 따라가기
- **상태 표시** — 로딩 스켈레톤, 오프라인, 서버 깨우는 중, 운행 종료, 한도 초과, 오류 + 다시 시도

## 구조

```mermaid
flowchart LR
  subgraph Device["Android 앱 (Expo / React Native)"]
    UI["화면<br/>검색 · 노선 상세 · 노선도 · 현황판"] --> Q["TanStack Query<br/>폴링: 화면 포커스 + 포그라운드 + 온라인일 때만"]
    Q --> C["타입 API 클라이언트<br/>(OpenAPI에서 생성)"]
  end
  C -- "HTTPS · gzip" --> S
  subgraph Cloud["Cloud Run (서울)"]
    S["FastAPI<br/>라우터 → 서비스 → 데이터 소스"] --> K["공유 캐시<br/>15초 실시간 · 24시간 정적<br/>single-flight · LRU"]
    K --> B["일일 호출 예산 가드"]
  end
  B -- "캐시 미스만" --> API["서울시 버스 Open API<br/>(공공데이터포털)"]
```

| 디렉터리 | 내용 |
|---|---|
| [`app/`](app/README.md) | Expo SDK 58 / React Native 0.88 / TypeScript strict, Expo Router, TanStack Query, react-native-svg, i18next |
| [`server/`](server/README.md) | FastAPI, httpx, pydantic. 데이터 소스: `dummy`(결정적 더미) / `live` / `record` / `replay` |
| `contract/openapi.json` | 앱↔서버 계약. 서버 코드에서 생성하고 앱 타입은 여기서 생성 — CI가 불일치를 막음 |
| [`docs/`](docs/) | 시나리오·데이터·디자인·백엔드·프론트·테스트·검증·배포 문서(아래) |

## 설계에서 고민한 것

| 문제 | 판단 |
|---|---|
| 공공 API 개발계정은 **기능당 하루 1,000회**, 모든 사용자가 공유 | 앱은 공공 API를 직접 부르지 않는다. 서버가 15초 공유 캐시와 single-flight로 **같은 노선·정류장은 사용자 수와 무관하게 15초에 1회**만 상류 호출. 기능별 일일 예산(900, 검색 300)을 넘으면 캐시 응답만 제공 |
| 실시간 갱신 비용 | 화면이 보이고 앱이 포그라운드이며 온라인일 때만 폴링, 화면 이탈 시 요청 취소. 15초 갱신 때 바뀐 행만 다시 그림(정류장 113개 노선: 첫 렌더 627회 → 갱신 38회) |
| 첫 화면 지연(서버 콜드 스타트 약 5초) | 앱 시작·복귀 시 서버 미리 깨우기, 상세·실시간 요청 병렬화, 이미 아는 노선 요약으로 헤더 즉시 표시 |
| 큰 응답 | gzip + 경로 좌표 축소(1m 단순화): 노선 경로 54KB → 3.3KB(−94%), 15초 버스 갱신 4.7KB → 0.7KB |
| 포털 문서와 실제 API 경로가 다름 | 녹화(record) 워크플로로 실제 응답을 확인·저장하고, 재생(replay)으로 테스트 — 키는 GitHub Secrets에만 |
| 실데이터 없이 끝까지 개발 | 시각만으로 결정되는 더미 데이터 소스(노선 13개, 오류 재현 노선 포함). 같은 시각 → 같은 결과라 테스트 재현 가능 |

## 품질

- **테스트**: 서버 pytest 669개, 앱 jest(React Native Testing Library) 581개. 실데이터 녹화본 재생 테스트, 더미 값 골든 테스트 포함
- **CI (GitHub Actions)**: 서버(ruff·pytest·계약 최신·Docker 빌드), 앱(타입 생성 최신·tsc·eslint·jest·번들), Android release APK 빌드 + **실제 APK 권한 허용 목록 검사**
- **보안 점검** (OWASP API Top 10·MASVS 기준, [`docs/07`](docs/07_검증결과.md)): 입력 검증(ASCII 숫자 ID, 본문 크기 실제 바이트 기준), 모든 오류 `{code,message}`(내부 정보 미노출), 다른 기기 알림 접근 차단, 로그의 기기 ID·서비스 키 마스킹, 비밀값 스캔(코드·번들·git 이력), 릴리스 빌드 https만, 앱 권한 7개
- **접근성**: WCAG 2.2 AA 명암비(토큰 29쌍 계산), 터치 영역 48dp, 스크린리더 라벨·live region 범위, 글자 배율 2배까지

## 개발 방식

역할별로 **문서를 먼저 쓰고 구현**했습니다 — 시나리오 → 데이터 구조 ‖ 디자인 → 백엔드 ‖ 테스트 계획 → 프론트엔드 → 검증 → 수정 → 재검증. 각 단계의 문서 작성·구현·검증은 Claude Code(조율 세션 + 역할별 에이전트)로 진행했고, 범위와 주요 결정(검색 방식, 서버·배포 선택, 지연 개선 범위 등), 실기기 점검, 병합은 직접 했습니다. 검증 라운드에서 나온 결함은 재현 테스트(`xfail strict` / `it.failing`)로 먼저 고정한 뒤 고쳤습니다.

| 문서 | 내용 |
|---|---|
| [00 운영 규칙](docs/00_운영규칙.md) | 역할·산출물·네이밍·모듈화·완료 기준 |
| [01 시나리오](docs/01_시나리오.md) | 페르소나, 화면 S01~S08, 기능·비기능 요구, 수용 기준 |
| [02 데이터 구조](docs/02_데이터구조.md) | 엔티티·API 스키마·더미 데이터셋·실데이터 매핑 |
| [03 디자인](docs/03_디자인.md) | 토큰·컴포넌트·레이아웃 (M3·HIG·WCAG 근거) |
| [04 백엔드](docs/04_백엔드.md) · [05 프론트엔드](docs/05_프론트엔드.md) | 구현 설계 |
| [06 테스트 계획](docs/06_테스트계획.md) · [07 검증 결과](docs/07_검증결과.md) | 보안·사용성 점검과 결과 |
| [08 배포](docs/08_배포.md) · [09 APK 빌드](docs/09_APK빌드.md) | Cloud Run(GitHub OIDC), APK 빌드 |
| [10](docs/10_지연개선_백엔드안.md) · [11](docs/11_지연개선_프론트안.md) · [12](docs/12_지연개선_통합안.md) | 지연 측정과 개선안 |

## 실행

```bash
# 서버 (더미 데이터, 키 불필요)
cd server && uv sync && uv run uvicorn app.main:app --port 8000

# 앱 (Android 개발 빌드)
cd app && npm install && cp .env.example .env && npx expo run:android
```

Android APK는 [Releases](../../releases)에서 받을 수 있습니다(점검용, debug keystore 서명). 매 빌드의 APK는 GitHub Actions `android-apk` 결과물(artifact, 14일 보관)로도 나옵니다. iOS는 코드 레벨 대응만 했고 실기기로 확인하지 않았습니다.

## 데이터 출처

서울특별시 버스 노선·위치·도착·정류소 정보(공공데이터포털), 공공누리 제1유형(출처표시). 더미 모드의 정류장·차량번호는 생성된 가짜 값입니다.
