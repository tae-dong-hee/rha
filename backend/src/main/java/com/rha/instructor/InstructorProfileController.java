package com.rha.instructor;

import com.rha.activity.ActivityAction;
import com.rha.activity.ActivityLogRecorder;
import com.rha.auth.AuthenticatedMember;
import com.rha.common.error.ApiException;
import com.rha.common.error.ErrorCode;
import com.rha.member.AdminGuard;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class InstructorProfileController {
    record Profile(String key, String name, String role, String revision, String extension) {}
    record Order(List<String> previous, List<String> keys) {}

    private final JdbcTemplate db;
    private final AdminGuard guard;
    private final ActivityLogRecorder log;

    public InstructorProfileController(JdbcTemplate db, AdminGuard guard, ActivityLogRecorder log) {
        this.db = db;
        this.guard = guard;
        this.log = log;
    }

    @GetMapping("/instructor-media/index.json")
    public ResponseEntity<List<Profile>> list() {
        var profiles = db.query("SELECT profile_key, name, role_label, revision, photo_type FROM instructor_profiles ORDER BY position",
                (rs, n) -> new Profile(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5)));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profiles);
    }

    @GetMapping("/instructor-media/photos/{revision}/{file}")
    public ResponseEntity<byte[]> image(@PathVariable UUID revision, @PathVariable String file) {
        boolean thumb = file.equals("thumbnail.jpg");
        var rows = db.query("SELECT " + (thumb ? "thumbnail" : "photo") + ", photo_type FROM instructor_profiles WHERE revision = ?",
                (rs, n) -> {
                    String ext = rs.getString(2);
                    if (!thumb && !file.equals("original." + ext)) throw new ApiException(ErrorCode.NOT_FOUND);
                    return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                            .contentType(thumb || ext.equals("jpg") ? MediaType.IMAGE_JPEG : MediaType.IMAGE_PNG)
                            .body(rs.getBytes(1));
                }, revision);
        return rows.stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    @PostMapping(value = "/instructor-profiles", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void create(@AuthenticationPrincipal AuthenticatedMember me, @RequestParam UUID key,
            @RequestParam String name, @RequestParam String role, @RequestParam MultipartFile photo) {
        guard.requireAdmin(me.id());
        name = name.strip();
        role = role.strip();
        if (name.isEmpty() || name.length() > 50 || role.isEmpty() || role.length() > 30) throw new ApiException(ErrorCode.INVALID_INPUT);
        var image = ProfilePhoto.read(photo);
        lockWrites();
        int inserted = db.update("""
                INSERT INTO instructor_profiles(profile_key,name,role_label,position,revision,photo_type,photo,thumbnail)
                SELECT ?, ?, ?, COALESCE(MAX(position),0) + 1, ?, ?, ?, ? FROM instructor_profiles
                ON CONFLICT (profile_key) DO NOTHING
                """, key.toString(), name, role, UUID.randomUUID(), image.extension(), image.original(), image.thumbnail());
        if (inserted == 0) throw conflict();
        log.record(ActivityAction.INSTRUCTOR_PROFILE_CREATED, me.id(), null, "INSTRUCTOR_PROFILE", null, name + " 강사 소개 등록");
    }

    @PutMapping(value = "/instructor-profiles/{key}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void replace(@AuthenticationPrincipal AuthenticatedMember me, @PathVariable String key,
            @RequestParam String revision, @RequestParam MultipartFile photo) {
        guard.requireAdmin(me.id());
        var image = ProfilePhoto.read(photo);
        lockWrites();
        var versions = db.queryForList("SELECT COALESCE(revision::text,'original') FROM instructor_profiles WHERE profile_key = ?", String.class, key);
        if (versions.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        if (!versions.get(0).equals(revision)) throw conflict();
        db.update("UPDATE instructor_profiles SET revision=?, photo_type=?, photo=?, thumbnail=? WHERE profile_key=?",
                UUID.randomUUID(), image.extension(), image.original(), image.thumbnail(), key);
        log.record(ActivityAction.INSTRUCTOR_PHOTO_CHANGED, me.id(), null, "INSTRUCTOR_PROFILE", null, "강사 소개 사진 교체 (" + key + ")");
    }

    @DeleteMapping("/instructor-profiles/{key}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@AuthenticationPrincipal AuthenticatedMember me, @PathVariable String key,
            @RequestParam String revision) {
        guard.requireAdmin(me.id());
        lockWrites();
        record Target(String name, String revision, int position) {}
        var target = db.query("SELECT name, COALESCE(revision::text, 'original'), position FROM instructor_profiles WHERE profile_key=?",
                        (rs, n) -> new Target(rs.getString(1), rs.getString(2), rs.getInt(3)), key)
                .stream().findFirst().orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!target.revision().equals(revision)) throw conflict();
        db.update("DELETE FROM instructor_profiles WHERE profile_key=?", key);
        db.update("UPDATE instructor_profiles SET position=position-1 WHERE position>?", target.position());
        log.record(ActivityAction.INSTRUCTOR_PROFILE_DELETED, me.id(), null, "INSTRUCTOR_PROFILE", null,
                target.name() + " 강사 소개 삭제 (" + key + ")");
    }

    @PutMapping("/instructor-profiles/order")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void reorder(@AuthenticationPrincipal AuthenticatedMember me, @RequestBody Order order) {
        guard.requireAdmin(me.id());
        if (order.keys() == null || order.previous() == null) throw new ApiException(ErrorCode.INVALID_INPUT);
        lockWrites();
        var keys = db.queryForList("SELECT profile_key FROM instructor_profiles ORDER BY position", String.class);
        if (!keys.equals(order.previous())) throw conflict();
        if (keys.size() != order.keys().size() || !new HashSet<>(keys).equals(new HashSet<>(order.keys())))
            throw new ApiException(ErrorCode.INVALID_INPUT);
        if (keys.equals(order.keys())) return;
        for (int i = 0; i < keys.size(); i++)
            db.update("UPDATE instructor_profiles SET position=? WHERE profile_key=?", i + 1, order.keys().get(i));
        log.record(ActivityAction.INSTRUCTOR_PROFILE_ORDERED, me.id(), null, "INSTRUCTOR_PROFILE", null, "강사 소개 표시 순서 변경");
    }

    private void lockWrites() {
        db.execute("LOCK TABLE instructor_profiles IN SHARE ROW EXCLUSIVE MODE");
    }

    private ApiException conflict() {
        return new ApiException(ErrorCode.INSTRUCTOR_PROFILE_CONFLICT);
    }
}
