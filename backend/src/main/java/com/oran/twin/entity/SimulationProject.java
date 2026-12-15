package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
@Entity @Table(name="simulation_project") @Data
public class SimulationProject {
 @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
 @Column(nullable=false,unique=true,length=120) private String name;
 @Column(nullable=false) private java.time.Instant createdAt=java.time.Instant.now();
}
