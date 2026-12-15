package com.oran.twin.entity;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDateTime;

@Entity
@Table(name = "saved_scenes")
@Data
public class SavedScene {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String name;           // 場景名稱

    @Column(columnDefinition = "TEXT")
    private String sceneJson;      // 整個 scene 物件

    @Column(columnDefinition = "TEXT")
    private String rusJson;        // rus 陣列

    // UE measurements and runtime PM fields can exceed MySQL TEXT's 64 KiB limit.
    @Column(columnDefinition = "LONGTEXT")
    private String uesJson;        // ues 陣列

    @Column(columnDefinition = "TEXT")
    private String wallsJson;

    @Column(columnDefinition = "TEXT")
    private String radioControlJson;

    private Long projectId;

    private LocalDateTime savedAt;

    @PrePersist
    protected void onCreate() {
        this.savedAt = LocalDateTime.now();
    }
}
