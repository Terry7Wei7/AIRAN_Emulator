package com.oran.twin.digitaltwin;
import jakarta.persistence.*;
import java.time.Instant;
@Entity
@Table(name="digital_twin_observation",indexes=@Index(name="idx_twin_received",columnList="received_at"))
public class TwinObservation {
 @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
 @Column(name="received_at",nullable=false) public Instant receivedAt;
 @Column(nullable=false,length=256) public String topic;
 public boolean retained;
 @Column(nullable=false,columnDefinition="LONGTEXT") public String payloadJson;
}
