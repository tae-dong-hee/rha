# 운영 PostgreSQL 백업

서울 운영 EC2의 PostgreSQL 16은 pgBackRest로 전체 백업, 차등 백업, WAL을 같은 리전의 비공개 S3 경로 `s3://rha-prod-710911221548/postgres-backup/`에 저장한다. EC2 역할로 인증한다.

## 운영 설정

- 이미지의 Dockerfile과 pgBackRest 설정 원본은 `deploy/postgres-backup/`에 있다. 서버의 빌드 경로는 `/opt/rha/postgres-backup/image/`이다.
- `compose.override.yaml`은 서버의 `/opt/rha/compose.override.yaml`에 설치한다. 운영 배포 스크립트는 기본 Compose 파일과 이 파일을 함께 읽는다. 원래 영구 볼륨은 `rha-postgres-data`이다.
- `rha-postgres-full.timer`는 일요일 03:00 KST, `rha-postgres-diff.timer`는 월요일부터 토요일까지 03:00 KST에 실행한다. 서비스와 타이머 원본은 같은 소스 디렉터리에 있다. 호스트가 꺼진 동안 놓친 일정은 systemd가 재가동 후 실행한다.
- WAL은 완성된 세그먼트마다 전송한다. 변경이 적을 때의 세그먼트 전환 설정은 60초다. 실제 S3 도착 시각은 전송 상태에 따라 달라진다.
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
