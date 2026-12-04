# BusNow

서울 시내버스 노선 검색, 실시간 버스 위치(목록·지도), 정류장 도착 정보와 도착 알림(FCM)을 제공하는 React Native 앱과 FastAPI 서버.

| 디렉터리 | 내용 |
|---|---|
| `server/` | FastAPI — 공공 API 프록시·정규화·캐시·녹화/재생 ([README](server/README.md)) |
| `contract/openapi.json` | 앱↔서버 계약. 서버 코드에서 생성하고, 앱 타입은 여기서 생성 |
| `app/` | React Native (Expo SDK 58) 앱 ([README](app/README.md)) |

데이터 출처: 서울특별시 버스 노선·위치·도착·정류소 정보 (공공데이터포털), 공공누리 제1유형.
