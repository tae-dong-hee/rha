FROM postgres:16-alpine@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d
RUN apk upgrade --no-cache && apk add --no-cache pgbackrest=2.58.0-r0
COPY pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
