package com.rha.member;

import com.rha.common.error.ApiException;
import com.rha.common.error.ErrorCode;
import com.rha.common.validation.RequestValidator;
import com.rha.lessontype.LessonType;
import com.rha.lessontype.LessonTypeRepository;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.rha.activity.ActivityAction;
import com.rha.activity.ActivityChange;
import com.rha.activity.ActivityLogRecorder;

@Service
public class PermissionService {

    private static final List<PermissionResponse> BASE_PERMISSIONS = List.of(
            new PermissionResponse(MemberPermission.READ_PUBLIC_LESSONS, "다른 강사 공개 수업 조회",
                    "공개된 일정만 볼 수 있습니다. 예약자 명단은 보이지 않습니다."),
            new PermissionResponse(MemberAdminService.MEMBER_READ, "회원 조회", "회원 정보와 예약 내역을 조회할 수 있다."));

    private final MemberRepository memberRepository;
    private final MemberPermissionRepository permissionRepository;
    private final LessonTypeRepository lessonTypeRepository;
    private final AdminGuard adminGuard;
    private final RequestValidator requestValidator;
    private final ActivityLogRecorder activityLogRecorder;

    public PermissionService(MemberRepository memberRepository, MemberPermissionRepository permissionRepository,
            LessonTypeRepository lessonTypeRepository, AdminGuard adminGuard, RequestValidator requestValidator,
            ActivityLogRecorder activityLogRecorder) {
        this.memberRepository = memberRepository;
        this.permissionRepository = permissionRepository;
        this.lessonTypeRepository = lessonTypeRepository;
        this.adminGuard = adminGuard;
        this.requestValidator = requestValidator;
        this.activityLogRecorder = activityLogRecorder;
    }

    /** 부여 가능한 권한 목록. 활성 수업 유형마다 개설, 수정, 취소 권한이 더해진다. */
    @Transactional(readOnly = true)
    public PermissionListResponse getPermissions(Long callerId) {
        adminGuard.requireAdmin(callerId);
        return new PermissionListResponse(availablePermissions());
    }

    @Transactional(readOnly = true)
    public MemberPermissionsResponse getMemberPermissions(Long callerId, Long memberId) {
        adminGuard.requireAdmin(callerId);
        findMember(memberId);
        return new MemberPermissionsResponse(codesOf(memberId));
    }

    /**
     * 보유 권한을 전달한 목록으로 교체한다. 유지되는 권한은 부여자와 부여 시각을 그대로 두고,
     * 새로 추가되는 권한만 호출자를 부여자로 기록한다.
     */
    @Transactional
    public MemberPermissionsResponse updateMemberPermissions(Long callerId, Long memberId,
            MemberPermissionsRequest request) {
        adminGuard.requireAdmin(callerId);
        requestValidator.validate(request);
        Member target = findMember(memberId);
        if (!target.isRole(MemberRole.INSTRUCTOR)) {
            throw new ApiException(ErrorCode.PERMISSION_TARGET_INVALID);
        }

        Set<String> requested = new HashSet<>(request.permissions());
        if (requested.size() != request.permissions().size() || !availableCodes().containsAll(requested)) {
            throw new ApiException(ErrorCode.INVALID_PERMISSION);
        }

        Set<String> existing = new HashSet<>(codesOf(memberId));
        List<MemberPermission.Key> toRevoke = existing.stream()
                .filter(code -> !requested.contains(code))
                .map(code -> new MemberPermission.Key(memberId, code))
                .toList();
        permissionRepository.deleteAllById(toRevoke);

        Instant now = Instant.now();
        List<MemberPermission> toGrant = requested.stream()
                .filter(code -> !existing.contains(code))
                .map(code -> MemberPermission.grant(memberId, code, callerId, now))
                .toList();
        permissionRepository.saveAll(toGrant);

        activityLogRecorder.record(ActivityAction.PERMISSIONS_UPDATED, callerId, memberId, "MEMBER", memberId,
                "강사 '" + target.getName() + "' 권한 설정",
                ActivityChange.ifChanged("permissions", joined(existing), joined(requested)));
        return new MemberPermissionsResponse(requested.stream().sorted(Comparator.naturalOrder()).toList());
    }

    private static String joined(Set<String> codes) {
        return codes.stream().sorted().collect(java.util.stream.Collectors.joining(","));
    }

    private List<PermissionResponse> availablePermissions() {
        List<PermissionResponse> permissions = new ArrayList<>(BASE_PERMISSIONS);
        for (LessonType type : lessonTypeRepository.findByActiveTrueOrderByCodeAsc()) {
            permissions.add(new PermissionResponse("LESSON_CREATE:" + type.getCode(), type.getName() + " 수업 개설",
                    type.getName() + " 유형의 본인 수업을 개설할 수 있다."));
            permissions.add(new PermissionResponse("LESSON_UPDATE:" + type.getCode(), type.getName() + " 수업 수정",
                    type.getName() + " 유형의 본인 수업을 수정하고 공개 상태를 바꿀 수 있다."));
            permissions.add(new PermissionResponse("LESSON_CANCEL:" + type.getCode(), type.getName() + " 수업 취소",
                    type.getName() + " 유형의 본인 수업 전체를 취소할 수 있다."));
        }
        return permissions.stream().sorted(Comparator.comparing(PermissionResponse::code)).toList();
    }

    private Set<String> availableCodes() {
        Set<String> codes = new HashSet<>();
        availablePermissions().forEach(permission -> codes.add(permission.code()));
        return codes;
    }

    private List<String> codesOf(Long memberId) {
        return permissionRepository.findByMemberIdInOrderByPermissionCode(List.of(memberId))
                .stream().map(MemberPermission::getPermissionCode).toList();
    }

    private Member findMember(Long memberId) {
        return memberRepository.findById(memberId)
                .filter(member -> !member.isDeleted())
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }
}
