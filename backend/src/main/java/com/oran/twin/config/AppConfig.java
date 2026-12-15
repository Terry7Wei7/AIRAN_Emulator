package com.oran.twin.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;
import java.util.concurrent.Executor;

@Configuration
@EnableAsync
public class AppConfig implements WebMvcConfigurer {

    //@Value("${app.cors.allowed-origins:http://localhost:3000}")
    //private String allowedOrigins;

    // ── CORS（開發用，讓 React :3000 打 Spring :8080）─────────
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        //registry.addMapping("/api/**")
        registry.addMapping("/**")
                .allowedOriginPatterns("*") // 改用 allowedOriginPatterns，可相容 ngrok 且支援 allowCredentials(true)
                //.allowedOrigins(allowedOrigins.split(","))
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(true);

        registry.addMapping("/ws/**")
                .allowedOriginPatterns("*")
                //.allowedOrigins(allowedOrigins.split(","))
                .allowedMethods("GET", "POST");
    }

    // ── ObjectMapper（ISO-8601 時間格式）──────────────────────
    @Bean
    public ObjectMapper objectMapper() {
        ObjectMapper mapper = new ObjectMapper();
        mapper.registerModule(new JavaTimeModule());
        mapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        return mapper;
    }

    // ── Async 執行緒池（策略下發用）──────────────────────────
    @Bean(name = "deployExecutor")
    public Executor deployExecutor() {
        ThreadPoolTaskExecutor exec = new ThreadPoolTaskExecutor();
        exec.setCorePoolSize(2);
        exec.setMaxPoolSize(5);
        exec.setQueueCapacity(20);
        exec.setThreadNamePrefix("deploy-");
        exec.initialize();
        return exec;
    }
}
