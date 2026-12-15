package com.oran.twin.digitaltwin;
import jakarta.persistence.*;
import java.time.Instant;
@Entity
@Table(name="digital_twin_comparison",indexes=@Index(name="idx_twin_comparison_time",columnList="created_at"))
public class TwinComparison {
 @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
 @Column(name="created_at",nullable=false) public Instant createdAt;
 public Long sceneId;
 @Column(nullable=false,columnDefinition="LONGTEXT") public String inputJson;
 @Column(nullable=false,columnDefinition="LONGTEXT") public String resultJson;
 public String modelVersion;
}
