# BusNow Android APK 빌드 (실기기 점검용)

> 작성 2026-12-04 · 목적: 사용자 기기 수동 점검(07 §6)용 APK를 GitHub Actions로 만든다. 스토어 배포용이 아니다.

## 1. 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 빌드 종류 | **release** (`assembleRelease`) | JS 번들이 APK 안에 들어가 개발 서버(Metro) 없이 실행된다. 배포판과 같은 정책(https만, 05 §11)으로 점검 |
| 서버 | Cloud Run `https://busnow-server-798362580835.asia-northeast3.run.app` (08) | 빌드 시 `EXPO_PUBLIC_API_BASE_URL`로 주입. 저장소 변수 `BUSNOW_API_URL`이 있으면 그 값 우선 |
| 서명 | Expo/React Native 템플릿 기본값(**debug keystore로 release 서명**) | 점검용 사이드로드에는 충분. 지도 키 제한에 등록한 SHA-1(`5E:8F:…:F6:25`)과 같다 |
| 배포용 서명 키 | 만들지 않음(V2, Google Play 단계) | 키 보관·Secrets 관리가 필요해 범위 밖 |
| CPU 구조(ABI) | **arm64-v8a만** | 점검 기기(Android 13+)는 arm64. 기본 4종(arm64·armv7·x86·x86_64) 빌드는 GitHub 러너에서 45분 제한을 넘김(2026-12-04 첫 실행) |
| 권한 | 허용 목록 `app/android-permissions.allow`(인터넷, 네트워크 상태, 알림 표시, 진동, 재부팅 후 예약 알림 유지, wake lock, 시스템 내부 receiver 권한) 외에는 `app.json` `blockedPermissions`로 제거. 빌드 후 `aapt2 dump badging`으로 실제 APK를 검사해 목록 밖 권한이 있으면 실패 | 2026-12-04 첫 APK가 29개 권한을 요청(라이브러리 매니페스트 병합: 보안 저장소의 생체인증, 알림의 FCM·배지 15종, 설치 경로, 와이파이 상태). `expo config --type introspect`는 라이브러리 병합 전이라 이를 잡지 못함 |
| 산출물 | Actions 결과물(artifact) `busnow-<커밋 7자리>.apk`, 보관 14일 | 저장소에 바이너리를 커밋하지 않는다 |
| 네이티브 폴더 | `npx expo prebuild --clean`으로 매번 생성, 커밋하지 않음 | CNG 원칙(05). 설정은 `app.json`·플러그인에만 |

## 2. 워크플로 `.github/workflows/android-apk.yml`

- 트리거: 수동 실행(main), `app/**` 변경이 있는 PR, main 푸시
- 단계: Node 22 + JDK 17 → `npm ci` → `expo prebuild --platform android --clean` → `./gradlew assembleRelease` → APK 이름 변경 → 업로드 → 실행 요약에 크기·SHA-256 표시
- 비밀값 없음(서버 주소는 공개 정보)

## 3. 사용자 설치 방법

1. GitHub `mwe0106/busnow` → Actions → `android-apk` → 최신 성공 실행 → 하단 Artifacts에서 `busnow-apk` 다운로드(zip 안에 `.apk`)
2. 폰으로 옮기거나 폰 브라우저로 같은 페이지에서 받기
3. 설치 시 "출처를 알 수 없는 앱 설치 허용"을 그 앱(파일 관리자·브라우저)에만 켜고, 설치 후 다시 끈다
4. 처음 열면 서버가 꺼져 있었다면 몇 초간 "서버를 깨우는 중"이 보일 수 있다(정상)
5. 이후 07 §6 체크리스트대로 점검 — 단, 07 §6의 "개발 빌드 + 로컬 서버" 준비 단계는 이 APK로 대체한다

## 4. 알려진 한계

- debug keystore 서명이라 같은 패키지명의 다른 앱(스토어 정식판)과는 서로 업데이트가 안 된다 → 점검용 한정
- iOS 빌드 없음(장비 없음, 01 가정)
- 서버가 실데이터(`live`) 모드라 공공 API 개발계정 한도(기능당 하루 1,000회)를 쓴다. 점검이 길어지면 서버를 `dummy`로 바꿔 재배포(08 §2)

## 5. 릴리스 (2026-12-11 추가)

artifact는 14일 뒤 삭제되므로, 오래 공유할 APK는 GitHub Release로 남긴다. Actions → `android-apk` → **Run workflow** → `release_tag`에 `v1.2.3` 형식 입력 → 빌드 후 `release` 작업이 그 태그로 Release를 만들고 APK·SHA-256을 붙인다. 권한은 `release` 작업에만 `contents: write`.
