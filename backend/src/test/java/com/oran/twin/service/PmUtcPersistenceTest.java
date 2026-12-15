package com.oran.twin.service;
import com.oran.twin.entity.PmTickSample;
import com.oran.twin.entity.PmSimulationRun;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;
import java.time.Instant;
import java.util.TimeZone;
import static org.junit.jupiter.api.Assertions.*;

@DataJpaTest(properties={"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect","spring.jpa.hibernate.ddl-auto=create-drop"},showSql=false)
class PmUtcPersistenceTest {
 @Autowired TestEntityManager em;
 @Test void instantRoundTripDoesNotDependOnJvmDefaultTimeZone(){
  TimeZone original=TimeZone.getDefault();
  try {
   TimeZone.setDefault(TimeZone.getTimeZone("Asia/Taipei"));
   Instant instant=Instant.parse("2026-12-07T09:00:00.123456Z");
   PmSimulationRun run=new PmSimulationRun();run.setId("utc-test");run.setSceneId(19L);run.setStartedAt(instant);em.persist(run);
   PmTickSample sample=new PmTickSample();sample.setSceneId(19L);sample.setRunId(run.getId());sample.setTick(0);sample.setRecordedAt(instant);
   Long id=em.persistAndGetId(sample,Long.class);em.flush();em.clear();
   assertEquals(instant,em.find(PmTickSample.class,id).getRecordedAt());
   assertEquals(instant,em.find(PmSimulationRun.class,"utc-test").getStartedAt());
   TimeZone.setDefault(TimeZone.getTimeZone("America/Los_Angeles"));em.clear();
   assertEquals(instant,em.find(PmTickSample.class,id).getRecordedAt());
  } finally {TimeZone.setDefault(original);}
 }
}
