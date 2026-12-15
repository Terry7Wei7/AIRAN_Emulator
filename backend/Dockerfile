# 階段一：使用 Maven 進行專案編譯與打包 (Build Stage)
FROM maven:3.9.6-eclipse-temurin-17 AS build
WORKDIR /app

# 先複製 pom.xml 以利利用 Docker 快取機制下載依賴項
COPY pom.xml .
RUN mvn dependency:go-offline -B

# 複製所有原始碼並進行打包，跳過單元測試以加速打包
COPY src ./src
RUN mvn clean package -DskipTests

# 階段二：建立極簡的執行環境 (Run Stage)
FROM eclipse-temurin:17-jre-jammy
WORKDIR /app

# 從編譯階段將包好的 jar 檔複製過來
# 備註：請確保 target/ 下的 jar 檔名稱正確，通常是專案名-版本號.jar，如果不知道可以用 *.jar 匹配
COPY --from=build /app/target/*.jar app.jar

# 宣告後端對外開放的 Port (Spring Boot 預設通常是 8080)
EXPOSE 8080

# 啟動應用程式
ENTRYPOINT ["java", "-jar", "app.jar"]
