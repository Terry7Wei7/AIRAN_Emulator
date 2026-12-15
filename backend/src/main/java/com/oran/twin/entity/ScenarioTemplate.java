package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDateTime;
@Entity
@Table(name="scenario_templates")
@Data
public class ScenarioTemplate {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(nullable=false,length=100) private String name;
    @Column(length=4000) private String description;
    @Column(nullable=false,columnDefinition="LONGTEXT") private String configJson;
    private LocalDateTime createdAt;
    @PrePersist void created() { createdAt = LocalDateTime.now(); }
}
