# 운영 PostgreSQL 백업

서울 운영 EC2의 PostgreSQL 16은 pgBackRest로 전체 백업, 차등 백업, WAL을 같은 리전의 비공개 S3 경로 `s3://rha-prod-710911221548/postgres-backup/`에 저장한다. EC2 역할로 인증한다.

## 운영 설정

- 이미지의 Dockerfile과 pgBackRest 설정 원본은 `deploy/postgres-backup/`에 있다. 서버의 빌드 경로는 `/opt/rha/postgres-backup/image/`이다.
- `compose.override.yaml`은 서버의 `/opt/rha/compose.override.yaml`에 설치한다. 운영 배포 스크립트는 기본 Compose 파일과 이 파일을 함께 읽는다. 원래 영구 볼륨은 `rha-postgres-data`이다.
- `rha-postgres-full.timer`는 일요일 03:00 KST, `rha-postgres-diff.timer`는 월요일부터 토요일까지 03:00 KST에 실행한다. 서비스와 타이머 원본은 같은 소스 디렉터리에 있다. 호스트가 꺼진 동안 놓친 일정은 systemd가 재가동 후 실행한다.
- WAL은 완성된 세그먼트마다 전송한다. 변경이 적을 때의 세그먼트 전환 설정은 60초다. 실제 S3 도착 시각은 전송 상태에 따라 달라진다.
- 운영 백엔드를 배포할 때 실행 중인 DB 이미지가 저장소에 지정된 버전과 다르면 새 이미지를 먼저 빌드한다. 기존 볼륨과 정상 전체 백업을 확인하고 백업 작업과 같은 잠금을 잡은 뒤 DB 컨테이너를 교체한다. 교체 후 클러스터 식별자와 WAL 보관을 확인하고, 검증이 실패하면 기존 이미지로 복구한다.
- 전체 백업의 시간 기준 보존 기간은 14일이다. 복구에 필요한 이전 전체 백업과 WAL은 pgBackRest가 함께 관리한다. S3 객체 생성일로 일괄 만료시키면 복구에 필요한 WAL을 삭제할 수 있다.

## 점검 및 복원

운영 EC2에서 다음 명령으로 백업 목록, WAL 전송, 저장소 무결성, 예약 시각을 확인할 수 있다.

```sh
sudo docker exec -u postgres rha-postgres pgbackrest --stanza=rha info
sudo docker exec -u postgres rha-postgres pgbackrest --stanza=rha check
sudo docker exec -u postgres rha-postgres pgbackrest --stanza=rha verify
systemctl list-timers --all 'rha-postgres-*'
journalctl -u rha-postgres-backup@full -u rha-postgres-backup@diff
```

시점 복원은 빈 시험 볼륨에 같은 이미지를 사용한다. `postgres` 사용자 소유의 빈 PGDATA에 `pgbackrest --stanza=rha --type=time --target='UTC 시각과 오프셋' --target-action=pause restore`를 실행한다. 복원된 인스턴스는 외부 포트를 열지 않고 `archive_mode=off`로 시작한다. 목표 시각에서 재생이 정지했는지 확인하고, 운영 데이터와 시험 레코드를 대조한다. 목표 시점에 미완료 DDL이 잠금을 보유하면 검증용 인스턴스에서만 복구를 종료해 잠금을 해제한 뒤 조회한다.

### 최신 백업 복원 시험

1. 운영 볼륨과 분리된 빈 디스크 볼륨을 준비한다. 백업 압축 크기 외에 WAL 재생과 새 타임라인 생성 공간도 필요하다. 2026년 12월 시험에서는 512 MiB 메모리 디스크가 부족했고 별도 디스크에서 복원 직후 약 546 MiB를 사용했다. 매번 실제 여유 용량을 확인한다.
2. 운영과 동일한 DB 이미지에서 시험 볼륨만 연결하고 `pgbackrest --stanza=rha restore`를 실행한다. 포트를 열지 않고 `listen_addresses=''`, `archive_mode=off`와 로컬 소켓만 사용한다.
3. 서버가 연결을 받아도 WAL 재생 중일 수 있다. 최신 상태까지 복원할 때는 `SELECT pg_is_in_recovery(), pg_last_xact_replay_timestamp();`의 첫 값이 false가 되고 서버가 정상 실행 중인지 확인한다. 특정 시점에서 일시 정지하는 복원과 구분한다.
4. 운영과 시험 DB의 members, lessons, reservations 건수를 대조하고 시험 DB에서 `pg_dump --no-owner > /dev/null`의 종료 코드가 0인지 확인한다. 운영 중 변경이 있다면 기준 시각을 맞춰 재검증한다. 시험 서버를 종료하고 시험 볼륨만 제거한다.

## 장애 및 복구 메일

운영 EC2의 `rha-backup-monitor@prod.timer`가 30초마다 로컬 PostgreSQL을 점검한다. 백업 서비스는 종료 직후 같은 감시기에 성공 또는 실패를 기록한다.

- 전체 또는 차등 백업 실패 시 메일을 보내고, 정상 백업이 완료되면 복구 메일을 보낸다. 03:30 KST까지 예정된 백업의 성공 기록이 없어도 장애로 처리한다.
- `pg_stat_archiver`의 새 전송 실패 또는 120초 이상 대기한 완료 WAL 파일(`.ready`)이 경보 조건이다. 마지막 업로드 이후 경과 시간만으로 경보를 보내지 않는다. 실패 후 보관이 성공하고 대기가 해소되면 복구 메일을 보낸다.
- DB 상태 조회 자체가 실패한 경우는 별도 항목이다. 같은 장애가 계속되는 동안 중복 경보를 보내지 않는다.
- 전환 기록과 발송 대기 메일은 `/var/lib/rha-backup-monitor/prod/events.sqlite`에 저장한다. SMTP 오류 시 60초 이상 지난 다음 점검부터 순서대로 재시도한다. 발송 비밀은 전송할 때 운영 Parameter Store에서 읽는다.
- 감시기와 SMTP가 동작하는 동안 메일을 보낼 수 있다. EC2가 정지하거나 네트워크가 완전히 끊기면 서버에서 보내는 메일은 전송이 재개될 때까지 대기한다.

호스트 재구성 시 `deploy/postgres-backup/backup-monitor.py`를 `/opt/rha/postgres-backup/`에, 해당 디렉터리의 systemd 파일을 `/etc/systemd/system/`에 설치한다. `/etc/rha-backup-monitor/prod.env`에 `DB_CONTAINER=rha-postgres`와 승인된 `ALERT_TO` 주소를 지정한다. `systemctl daemon-reload` 후 `systemctl enable --now rha-backup-monitor@prod.timer`로 활성화한다. 상태 및 발송 기록은 `journalctl -u rha-backup-monitor@prod.service`로 확인한다.

## CloudWatch 외부 감시와 장애 문자

운영 환경 파일에 `RHA_HEALTH_INSTANCE_ID=i-0f7d70096621fa386`를 지정하면 감시기가 서울 리전 `RHA/Production`의 `BackupMonitorHealthy` 지표에 분당 한 번 상태를 기록한다. 정상은 1, 백업이나 WAL 경고는 0, DB 조회 장애는 -1이다. 여러 조건이 겹치면 가장 심각한 단계를 보낸다. 두 번의 점검 사이에 해소된 백업 장애도 다음 신호에 반영한다. 운영 인스턴스를 교체하면 환경 파일과 경보의 `InstanceId`를 함께 갱신한다.

CloudWatch는 동일 지표의 60초 최솟값을 기준으로 세 단계를 판정한다. `rha-prod-backup-monitor`는 음수 또는 감시 신호 누락 시 장애, `rha-prod-backup-monitor-warning`은 최솟값이 0일 때 경고, `rha-prod-backup-monitor-normal`은 최솟값이 1일 때 정상이다. 신호 누락은 이전 관측값의 평가가 끝날 때까지 몇 분 걸릴 수 있다.

EventBridge 규칙 `rha-prod-backup-monitor-sms`는 각 경보가 ALARM으로 **진입**할 때 해당 경보 설명을 짧은 문자로 SNS 주제 `rha-prod-db-incident-sms`에 전달한다. 정상 경보에서 ALARM은 정상 단계 진입을 뜻한다. 같은 단계가 계속되면 추가 전환이 생기지 않는다. 한 분 안에 여러 단계가 관측되면 가장 심각한 단계가 적용된다. 각 백업 장애와 복구의 세부 내역은 메일에서 확인한다. 신호 전송이 180초 이상 끊겼다가 재개되면 감시기가 전송 재개 메일을 보낸다.
