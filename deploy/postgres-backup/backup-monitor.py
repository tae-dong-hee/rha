#!/usr/bin/python3
"""Report backup and WAL incident transitions, keeping unsent mail across restarts."""
import argparse
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
import json
import os
from pathlib import Path
import re
import smtplib
import sqlite3
import ssl
import subprocess
import time
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")
WAL_LIMIT = 120
GRACE = timedelta(minutes=30)
MAIL_PREFIX = "/rha/prod/mail/"
LABELS = {"full": "전체 백업", "diff": "차등 백업", "wal": "WAL 전송", "probe": "DB 감시 연결",
          "heartbeat": "CloudWatch 감시 신호"}
SQL = """
SELECT json_build_object(
 'enabled', current_setting('archive_mode') IN ('on','always')
            AND (current_setting('archive_command') NOT IN ('','(disabled)') OR current_setting('archive_library') <> ''),
 'last_failure', coalesce(extract(epoch from last_failed_time),0),
 'last_success', coalesce(extract(epoch from last_archived_time),0),
 'waiting', (select count(*) from pg_ls_archive_statusdir() where name like '%.ready'),
 'age', coalesce((select extract(epoch from clock_timestamp()-min(modification))::integer
                  from pg_ls_archive_statusdir() where name like '%.ready'),0)
) FROM pg_stat_archiver
"""


def open_store(profile):
    path = Path("/var/lib/rha-backup-monitor") / profile
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(path / "events.sqlite", timeout=20)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS incident (kind TEXT PRIMARY KEY, active INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS checkpoint (name TEXT PRIMARY KEY, value REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, kind TEXT, active INTEGER,
            detail TEXT, occurred REAL, message_id TEXT UNIQUE);
    """)
    db.execute("INSERT OR IGNORE INTO checkpoint VALUES ('installation',?)", (time.time(),))
    db.commit()
    return db


def value(db, name):
    row = db.execute("SELECT value FROM checkpoint WHERE name=?", (name,)).fetchone()
    return row[0] if row else 0


def save(db, name, number):
    db.execute("INSERT OR REPLACE INTO checkpoint VALUES (?,?)", (name, number))


def transition(db, kind, active, detail):
    previous = db.execute("SELECT active FROM incident WHERE kind=?", (kind,)).fetchone()
    if bool(previous and previous[0]) == active:
        return
    if active:
        save(db, "last_probe_failure" if kind == "probe" else "last_incident", time.time())
    db.execute("INSERT OR REPLACE INTO incident VALUES (?,?)", (kind, int(active)))
    enqueue(db, kind, active, detail)


def enqueue(db, kind, active, detail):
    db.execute("INSERT INTO outbox(kind,active,detail,occurred,message_id) VALUES (?,?,?,?,?)",
               (kind, int(active), detail, time.time(), make_msgid(domain="rha-backup.local")))


def backup_result(db, kind):
    result = os.environ["SERVICE_RESULT"]
    if result == "success":
        save(db, kind + "_success", time.time())
        transition(db, kind, False, "pgBackRest 백업이 정상 완료됐습니다.")
        if kind == "full":
            transition(db, "diff", False, "새 전체 백업이 정상 완료돼 복구 기준점이 갱신됐습니다.")
    else:
        transition(db, kind, True, "백업 서비스 종료 결과: " + result)


def check_schedule(db):
    cutoff = datetime.now(KST) - GRACE
    due = cutoff.replace(hour=3, minute=0, second=0, microsecond=0)
    if due > cutoff:
        due -= timedelta(days=1)
    for kind in ("full", "diff"):
        day = due
        while (day.weekday() == 6) != (kind == "full"):
            day -= timedelta(days=1)
        last = value(db, kind + "_success")
        if kind == "diff":
            last = max(last, value(db, "full_success"))
        if max(last, value(db, "installation")) < day.timestamp():
            transition(db, kind, True, day.strftime("%m-%d 03:00 KST") + " 예약 백업의 완료 기록이 없습니다.")


def check_wal(db):
    try:
        result = subprocess.run(["docker", "exec", os.environ["DB_CONTAINER"], "psql", "-XAtq",
                                 "-v", "ON_ERROR_STOP=1", "-U", "rha", "-d", "rha", "-c", SQL],
                                capture_output=True, text=True, check=True, timeout=8)
        wal = json.loads(result.stdout)
    except (subprocess.SubprocessError, ValueError, OSError):
        transition(db, "probe", True, "PostgreSQL에서 WAL 상태를 조회할 수 없습니다.")
        return
    transition(db, "probe", False, "PostgreSQL 상태 조회가 정상화됐습니다.")
    failure = wal["last_failure"]
    fresh = failure > max(value(db, "last_failure"), value(db, "installation"))
    if failure:
        save(db, "last_failure", failure)
    if not wal["enabled"]:
        transition(db, "wal", True, "WAL 보관 설정이 비활성 상태입니다.")
    elif fresh or failure > wal["last_success"]:
        transition(db, "wal", True, "PostgreSQL이 WAL 보관 명령 실패를 기록했습니다.")
    elif wal["age"] >= WAL_LIMIT:
        transition(db, "wal", True, f"완료된 WAL {wal['waiting']}개 대기, 가장 오래된 대기 {wal['age']}초.")
    if wal["enabled"] and wal["waiting"] == 0 and wal["last_success"] >= failure:
        transition(db, "wal", False, "전송 대기 WAL이 0개이고 미복구 전송 실패가 없습니다.")


def publish_health(db, profile):
    instance = os.environ.get("RHA_HEALTH_INSTANCE_ID")
    if profile != "prod" or not instance:
        return
    now = time.time()
    last_sent = value(db, "metric_last_sent")
    last_incident = value(db, "last_incident")
    new_incident = last_incident > value(db, "metric_last_incident")
    last_probe = value(db, "last_probe_failure")
    new_probe = last_probe > value(db, "metric_last_probe")
    if int(now // 60) == int(last_sent // 60) and not (new_incident or new_probe):
        return
    active = {kind for kind, in db.execute("SELECT kind FROM incident WHERE active=1")}
    health = 1
    if new_probe or "probe" in active:
        health = -1
    elif active or new_incident:
        health = 0
    sample = {"MetricName": "BackupMonitorHealthy", "Unit": "Count",
              "Value": health,
              "Dimensions": [{"Name": "InstanceId", "Value": instance}]}
    try:
        subprocess.run(["aws", "cloudwatch", "put-metric-data", "--region", "ap-northeast-2",
                        "--namespace", "RHA/Production", "--metric-data", json.dumps([sample]),
                        "--cli-connect-timeout", "3", "--cli-read-timeout", "5"],
                       check=True, timeout=12, env={**os.environ, "AWS_MAX_ATTEMPTS": "1"})
    except (OSError, subprocess.SubprocessError) as exc:
        print("CloudWatch publish failed:", type(exc).__name__, flush=True)
        return
    with db:
        save(db, "metric_last_sent", now)
        save(db, "metric_last_incident", last_incident)
        save(db, "metric_last_probe", last_probe)
        if last_sent and now - last_sent >= 180:
            gap = int(now - last_sent)
            enqueue(db, "heartbeat", False, f"감시 신호 전송이 {gap}초 만에 재개됐습니다.")


def mail_config():
    names = [MAIL_PREFIX + key for key in ("host", "username", "password", "from")]
    response = subprocess.run(["aws", "ssm", "get-parameters", "--region", "ap-northeast-2",
                               "--with-decryption", "--names", *names, "--output", "json"],
                              capture_output=True, check=True, timeout=15)
    return {p["Name"].split("/")[-1]: p["Value"] for p in json.loads(response.stdout)["Parameters"]}


def deliver(db, profile):
    if time.time() < value(db, "retry_at"):
        return
    events = db.execute("SELECT * FROM outbox ORDER BY id").fetchall()
    if not events:
        return
    try:
        cfg = mail_config()
        with smtplib.SMTP(cfg["host"], 587, timeout=12) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(cfg["username"], cfg["password"])
            for event, kind, active, detail, occurred, msgid in events:
                msg = EmailMessage()
                msg["From"], msg["To"] = cfg["from"], os.environ["ALERT_TO"]
                state = "장애" if active else "복구"
                label = "르하 운영" if profile == "prod" else "르하 검증 " + profile
                msg["Subject"] = f"[{label}] {LABELS[kind]} {state}"
                msg["Message-ID"], msg["Date"] = msgid, formatdate(localtime=True)
                msg.set_content(datetime.fromtimestamp(occurred, KST).strftime("%Y-%m-%d %H:%M:%S KST") + "\n" + detail)
                server.send_message(msg)
                db.execute("DELETE FROM outbox WHERE id=?", (event,))
                db.commit()
                print(f"delivered profile={profile} kind={kind} active={active} message_id={msgid}", flush=True)
    except (OSError, KeyError, ValueError, smtplib.SMTPException, subprocess.SubprocessError) as exc:
        save(db, "retry_at", time.time() + 60)
        db.commit()
        raise RuntimeError("mail delivery failed: " + type(exc).__name__) from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("profile", type=str)
    parser.add_argument("kind", nargs="?", choices=("full", "diff"))
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,48}", args.profile):
        parser.error("invalid profile")
    os.umask(0o077)
    conn = open_store(args.profile)
    with conn:
        conn.execute("BEGIN IMMEDIATE")
        if args.kind:
            backup_result(conn, args.kind)
        else:
            check_schedule(conn)
            check_wal(conn)
    if not args.kind:
        publish_health(conn, args.profile)
        deliver(conn, args.profile)
