package com.oran.twin.repository;
import com.oran.twin.entity.ProjectSimulationTask;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;
public interface ProjectSimulationTaskRepository extends JpaRepository<ProjectSimulationTask,String> {
 List<ProjectSimulationTask> findByProjectIdOrderByStartedAtDesc(Long projectId);
 List<ProjectSimulationTask> findByStatusIn(java.util.Collection<String> statuses);
 interface CountRow {Long getProjectId();String getStatus();long getTotal();}
 @Query("select t.projectId as projectId,t.status as status,count(t) as total from ProjectSimulationTask t group by t.projectId,t.status") List<CountRow> counts();
 @Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE) @Query("select t from ProjectSimulationTask t where t.id=:id") Optional<ProjectSimulationTask> lock(@Param("id") String id);
 @Modifying @Query("update ProjectSimulationTask t set t.status='STOPPED',t.error='後端已重啟，任務未自動續跑',t.finishedAt=:at where t.status in ('STARTING','RUNNING')") int recover(@Param("at") java.time.Instant at);
}
