package com.oran.twin;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;

@SpringBootApplication
@EnableAsync
public class OranDigitalTwinApplication {
    public static void main(String[] args) {
        SpringApplication.run(OranDigitalTwinApplication.class, args);
    }
}
