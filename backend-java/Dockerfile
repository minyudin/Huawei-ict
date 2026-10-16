FROM maven:3.9-eclipse-temurin-17 AS build
ARG MAVEN_MIRROR=https://maven.aliyun.com/repository/public
WORKDIR /src
RUN mkdir -p /root/.m2 && printf '<settings><mirrors><mirror><id>m</id><mirrorOf>*</mirrorOf><url>%s</url></mirror></mirrors></settings>' "$MAVEN_MIRROR" > /root/.m2/settings.xml
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B -DskipTests package && cp target/myoguard-backend.jar /app.jar

FROM eclipse-temurin:17-jre
ENV TZ=Asia/Shanghai SPRING_PROFILES_ACTIVE=prod MYOGUARD_STORAGE_ROOT=/data/sessions
COPY --from=build /app.jar /app/app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-jar", "/app/app.jar"]
