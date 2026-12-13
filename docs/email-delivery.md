# 메일 발송 (2026-10-26)

## 결정

- 인증 코드·비밀번호 재설정·계정 초대 메일은 **SMTP**로 보낸다 (`backend/.../auth/SmtpMailer.java`).
- 지금은 도메인이 없으므로 **Gmail SMTP**를 쓴다. 도메인을 구입하면 **AWS SES SMTP**로 옮긴다.
- 발송 서비스는 환경변수(`MAIL_*`)로만 정한다. 전환할 때 코드는 바꾸지 않는다.

| 프로필 | 메일 구현 | 비고 |
| --- | --- | --- |
| `local` (기본값) | `LoggingEmailVerificationMailer`, `LoggingPasswordResetMailer` | 코드·토큰을 서버 로그에만 남긴다 |
| `prod` (배포 서버) | `SmtpMailer` | `MAIL_*` 중 하나라도 없으면 기동에 실패한다 |

배포 서버는 `deploy/compose.yaml`에서 `SPRING_PROFILES_ACTIVE=prod`로 실행한다. 이 설정이 없던 동안에는 배포 서버도 `local`로 동작해 메일이 발송되지 않았다.

## 설정 값 (AWS Parameter Store)

`scripts/deploy-app.sh`가 배포 시 아래 값을 읽어 백엔드 컨테이너에 넘긴다. **값이 없으면 백엔드·프론트 배포 모두 1단계에서 중단된다.**

| 파라미터 | 형식 | Gmail SMTP 값 |
| --- | --- | --- |
| `/rha/dev/mail/host` | String | `smtp.gmail.com` |
| `/rha/dev/mail/username` | String | 발송용 Gmail 주소 |
| `/rha/dev/mail/password` | SecureString | Gmail 앱 비밀번호 (16자리, 공백 제외) |
| `/rha/dev/mail/from` | String | 발송용 Gmail 주소 (Gmail은 로그인 계정과 다른 주소를 쓰면 로그인 계정으로 바꿔 보낸다) |

포트는 587(STARTTLS)로 고정한다. 바꿔야 하면 `MAIL_PORT`를 추가한다.

### Gmail 준비

1. 발송 전용 Gmail 계정을 만든다 (개인 계정 사용 금지).
2. Google 계정 → 보안 → 2단계 인증을 켠다.
3. Google 계정 → 보안 → 앱 비밀번호에서 비밀번호를 발급한다.
4. 위 표대로 Parameter Store에 등록한다.

```bash
aws ssm put-parameter --region ap-northeast-2 --name /rha/dev/mail/host     --type String       --value smtp.gmail.com
aws ssm put-parameter --region ap-northeast-2 --name /rha/dev/mail/username --type String       --value <gmail 주소>
aws ssm put-parameter --region ap-northeast-2 --name /rha/dev/mail/password --type SecureString --value <앱 비밀번호>
aws ssm put-parameter --region ap-northeast-2 --name /rha/dev/mail/from     --type String       --value <gmail 주소>
```

Gmail 개인 계정의 발송 한도는 하루 약 500통이다 (현재 예상 사용량 100통 미만).

## SES로 전환 (도메인 구입 후)

1. SES(ap-northeast-2)에 도메인을 등록하고 DKIM DNS 레코드를 추가해 인증한다.
2. SES 샌드박스 해제(프로덕션 액세스)를 신청한다. 승인 전에는 인증한 주소로만 보낼 수 있다.
3. SES 콘솔 → SMTP 설정에서 SMTP 자격 증명을 발급한다 (AWS 액세스 키와 다른 값).
4. Parameter Store 값을 바꾸고 백엔드 배포 워크플로를 수동 실행(`workflow_dispatch`)한다.
   (같은 이미지로 재실행하면 배포 스크립트가 건너뛸 수 있으므로, 건너뛰면 컨테이너를 재생성한다.)

| 파라미터 | SES 값 |
| --- | --- |
| `/rha/dev/mail/host` | `email-smtp.ap-northeast-2.amazonaws.com` |
| `/rha/dev/mail/username` | SES SMTP 사용자 이름 |
| `/rha/dev/mail/password` | SES SMTP 비밀번호 |
| `/rha/dev/mail/from` | `no-reply@<도메인>` |

## 메일 확인 후 이어하기

- 회원가입과 강사 등록은 코드 발송에 성공하면 같은 브라우저의 같은 사이트에서 5분 동안 이메일과 코드 입력 단계를 복원한다. 강사 등록은 요청한 관리자 계정에서만 복원한다. 저장소를 사용할 수 없거나 다른 브라우저에서 열었다면 ‘이미 받은 인증 코드 입력’을 선택하고 이메일과 코드를 입력한다.
- 비밀번호 찾기는 요청 후 30분 동안 메일 안내 또는 토큰 직접 입력 단계만 복원한다. 재설정과 초대 메일의 링크를 열면 저장된 단계보다 링크가 우선한다. 링크로 열었던 화면을 닫았다면 메일의 링크를 다시 열어야 한다.
- 브라우저의 localStorage에는 화면 구분, 만료 시각, 코드 발송에 사용한 이메일만 기록한다. 인증 코드, 인증 완료 토큰, 재설정 토큰, 비밀번호는 저장하지 않는다. 인증을 완료하거나 이메일을 변경하면 대기 정보를 지운다. 만료된 정보는 복원하지 않고 다음 조회 때 삭제한다.
- 화면을 복원할 때는 메일을 다시 요청하지 않는다. 코드와 링크의 유효 여부는 서버에서 검증한다.
