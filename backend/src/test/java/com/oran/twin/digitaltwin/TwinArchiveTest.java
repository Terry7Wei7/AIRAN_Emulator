package com.oran.twin.digitaltwin;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import java.time.Instant;
import static org.junit.jupiter.api.Assertions.*;
@DataJpaTest(showSql=false,properties={"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect","digital-twin.mqtt.enabled=false"})
class TwinArchiveTest {
 @Autowired TwinObservationRepository observations;
 @Autowired TwinComparisonRepository comparisons;
 @Test void rawAndComparisonArchivesPreserveLargeSnapshots(){
  var raw=new TwinObservation();raw.receivedAt=Instant.now();raw.topic="gnb/pm/cell";raw.payloadJson="x".repeat(80000);observations.saveAndFlush(raw);
  assertEquals(80000,observations.findById(raw.id).orElseThrow().payloadJson.length());
  var comparison=new TwinComparison();comparison.createdAt=Instant.now();comparison.sceneId=18L;comparison.inputJson="{\"observation\":{},\"scene\":{}}";comparison.resultJson="{}";comparison.modelVersion="java-3gpp-twin-v1";
  comparisons.saveAndFlush(comparison);assertEquals(18L,comparisons.findById(comparison.id).orElseThrow().sceneId);
 }
}
