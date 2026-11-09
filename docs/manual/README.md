# 사용자 매뉴얼

처음 서비스를 쓰는 사람을 위한 역할별 사용자 매뉴얼입니다. 실제 화면 캡처가 들어간 PDF로 배포합니다.

| 대상 | PDF | 원고 |
| --- | --- | --- |
| 회원 | [`pdf/R.HA_회원_사용자매뉴얼.pdf`](pdf/R.HA_회원_사용자매뉴얼.pdf) | [`src/member.html`](src/member.html) |
| 강사 | [`pdf/R.HA_강사_사용자매뉴얼.pdf`](pdf/R.HA_강사_사용자매뉴얼.pdf) | [`src/instructor.html`](src/instructor.html) |
| 관리자 | [`pdf/R.HA_관리자_사용자매뉴얼.pdf`](pdf/R.HA_관리자_사용자매뉴얼.pdf) | [`src/admin.html`](src/admin.html) |

## 구성

```text
docs/manual/
  build.cjs        화면 캡처 + PDF 생성 스크립트
  src/             매뉴얼 원고(HTML)와 공통 스타일(manual.css)
  images/          캡처 이미지 (common, member, instructor, admin)
  pdf/             생성된 PDF
```

## 다시 만들기

화면이나 문구가 바뀌면 스크립트로 캡처와 PDF를 다시 만듭니다.

```bash
cd frontend && npm ci
```

```bash
node docs/manual/build.cjs
```

- 스크립트가 프론트엔드를 목업 모드(`VITE_ENABLE_MOCKS=true`, 포트 5179)로 띄우고 Playwright로 화면을 캡처한 뒤 PDF를 만듭니다.
- 캡처만 하려면 `--capture-only`, 원고만 고쳤다면 `--pdf-only`를 붙입니다.
- 이미 띄운 서버를 쓰려면 `MANUAL_BASE_URL=http://localhost:5173`처럼 지정합니다. 이 서버도 목업 모드여야 합니다.
- Playwright가 없으면 `cd e2e && npm ci`를 먼저 실행합니다.
- 캡처 데이터는 목업 데이터(`frontend/src/mocks`)이고, 시각은 목업 기준 시각(2026-10-13 12:00 KST)으로 고정합니다.
- 목업에 없는 `GET /members/me`(내 정보)는 캡처할 때만 예시 프로필로 응답합니다.

## 수정 규칙

- 버튼·메뉴 이름은 실제 화면 문구와 똑같이 씁니다. 화면 문구가 바뀌면 원고도 함께 고칩니다.
- 그림의 빨간 번호(`build.cjs`의 `marks`)와 원고의 번호 설명(`ol.callouts`)은 순서를 맞춥니다.
- 새 화면을 추가하면 `build.cjs`의 해당 역할 캡처 함수에 단계를 추가하고, 원고에서 `../images/<역할>/<이름>.jpg`로 참조합니다.
