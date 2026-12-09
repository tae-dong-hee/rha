
# 1. Spring Boot 빌드
FROM eclipse-temurin:21-jdk-alpine@sha256:c07bb82e004a166b5d3d63b84ad70e2e822f228505e2e0c0b8dfdc2890d22f13 AS builder
RUN apk upgrade --no-cache

WORKDIR /app

# Gradle 설정
COPY gradlew .
COPY gradle/ gradle/
COPY build.gradle settings.gradle ./

# 소스 복사
COPY src/ src/

# 실행 권한 및 JAR 빌드
RUN chmod +x gradlew

RUN ./gradlew --no-daemon bootJar -x test

# 실행할 JAR 복사
RUN cp "$(find build/libs -maxdepth 1 -type f \
    -name '*.jar' ! -name '*-plain.jar' \
    -print -quit)" /app/app.jar

# 2. 실제 실행 이미지
FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70 AS runtime
RUN apk upgrade --no-cache

WORKDIR /app

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/app.jar"]

FROM runtime
COPY --from=builder /app/app.jar app.jar
