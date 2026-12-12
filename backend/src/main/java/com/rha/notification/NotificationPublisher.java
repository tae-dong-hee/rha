package com.rha.notification;

import com.rha.absence.Absence;
import com.rha.lesson.Lesson;
import com.rha.member.Member;
import com.rha.member.MemberRepository;
import com.rha.member.MemberRole;
import com.rha.member.MemberStatus;
import com.rha.pass.Pass;
import com.rha.reservation.Reservation;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Collection;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * 알림을 만든다. 원인이 되는 처리와 같은 트랜잭션에서 호출되므로 처리가 실패하면 알림도 만들어지지 않는다.
 * 날짜와 시각은 센터 현지 시각(Asia/Seoul)으로 표기한다.
 */
@Component
public class NotificationPublisher {

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("M월 d일 HH:mm")
            .withZone(ZoneId.of("Asia/Seoul"));

    private final NotificationRepository notificationRepository;
    private final MemberRepository memberRepository;

    public NotificationPublisher(NotificationRepository notificationRepository, MemberRepository memberRepository) {
        this.notificationRepository = notificationRepository;
        this.memberRepository = memberRepository;
    }

    /** 예약 회원에게는 이용권 복구를, 운영진에게는 수업 취소를 안내한다. */
    public void lessonCanceled(Lesson lesson, Collection<Long> memberIds) {
        String message = TIME.format(lesson.getStartAt()) + " " + lesson.getTitle()
                + " 수업이 취소되어 예약이 취소되고 이용권 횟수가 복구되었습니다.";
        for (Long memberId : memberIds) {
            send(memberId, "LESSON_CANCELED", "수업이 취소되었습니다", message, "LESSON", lesson.getId());
        }
        String staffMessage = TIME.format(lesson.getStartAt()) + " " + lesson.getTitle() + " 수업이 취소되었습니다.";
        send(lesson.getInstructorId(), "LESSON_CANCELED", "수업이 취소되었습니다", staffMessage, "LESSON", lesson.getId());
        for (Member admin : activeAdmins()) {
            send(admin.getId(), "LESSON_CANCELED", "수업이 취소되었습니다", staffMessage, "LESSON", lesson.getId());
        }
    }

    /** 회원 예약을 해당 수업의 담당 강사와 활동 중인 모든 관리자에게 보낸다. */
    public void reservationCreatedByMember(Reservation reservation, Lesson lesson, String memberName, Pass pass) {
        String schedule = TIME.format(lesson.getStartAt()) + " " + lesson.getTitle();
        String instructorMessage = memberName + " 회원이 " + schedule + " 수업을 예약했습니다.";
        send(lesson.getInstructorId(), "RESERVATION_CREATED_BY_MEMBER", "회원이 수업을 예약했습니다", instructorMessage,
                "RESERVATION", reservation.getId());

        String adminTitle = memberName + " 회원이 수업을 예약했습니다";
        String adminMessage = "총 " + pass.getTotalCount() + "회 중 " + pass.getRemainingCount() + "회 남음\n" + schedule;
        for (Member admin : activeAdmins()) {
            send(admin.getId(), "RESERVATION_CREATED_BY_MEMBER", adminTitle, adminMessage,
                    "RESERVATION", reservation.getId());
        }
    }

    public enum MemberReservationNotice {
        BOOKED("RESERVATION_BOOKED", "예약이 완료되었습니다"),
        CANCELED("RESERVATION_CANCELED", "예약이 취소되었습니다"),
        RESTORED("RESERVATION_RESTORED", "예약이 복원되었습니다"),
        KEPT("RESERVATION_KEPT", "취소 신청이 거절되어 예약이 유지되었습니다");

        private final String type;
        private final String title;

        MemberReservationNotice(String type, String title) {
            this.type = type;
            this.title = title;
        }
    }

    public void memberReservation(Reservation reservation, Lesson lesson, MemberReservationNotice notice,
            int remainingCount) {
        String message = TIME.format(lesson.getStartAt()) + " " + lesson.getTitle() + " — " + notice.title
                + ". 이용권 " + remainingCount + "회 남음.";
        send(reservation.getMemberId(), notice.type, notice.title, message, "RESERVATION", reservation.getId());
    }

    /** 관리자가 수업의 예약자 목록에서 회원의 취소 신청을 처리하도록 수업 상세로 연결한다. */
    public void reservationCancellationRequested(Lesson lesson, String memberName) {
        String message = memberName + " 회원이 " + TIME.format(lesson.getStartAt()) + " " + lesson.getTitle()
                + " 수업 예약 취소를 신청했습니다.";
        for (Member admin : activeAdmins()) {
            send(admin.getId(), "RESERVATION_CANCELED_BY_MEMBER", "회원이 예약 취소를 신청했습니다", message, "LESSON",
                    lesson.getId());
        }
    }

    /** 부재 신청을 활동 중인 모든 관리자에게 보낸다. */
    public void absenceRequested(Absence absence, String instructorName) {
        String message = instructorName + " 강사가 " + period(absence) + " 부재를 신청했습니다.";
        for (Member admin : activeAdmins()) {
            send(admin.getId(), "ABSENCE_REQUESTED", "부재 신청이 접수되었습니다", message, "ABSENCE", absence.getId());
        }
    }

    private List<Member> activeAdmins() {
        return memberRepository.findByRoleAndStatus(MemberRole.ADMIN, MemberStatus.ACTIVE,
                org.springframework.data.domain.Pageable.unpaged()).getContent();
    }

    public void absenceApproved(Absence absence) {
        send(absence.getInstructorId(), "ABSENCE_APPROVED", "부재가 승인되었습니다",
                period(absence) + " 부재 신청이 승인되었습니다.", "ABSENCE", absence.getId());
    }

    public void absenceCanceled(Absence absence) {
        send(absence.getInstructorId(), "ABSENCE_CANCELED", "부재 승인이 취소되었습니다",
                period(absence) + " 부재 승인이 관리자에 의해 취소되었습니다.", "ABSENCE", absence.getId());
    }

    public void absenceRejected(Absence absence) {
        String reason = absence.getRejectReason();
        String message = period(absence) + " 부재 신청이 반려되었습니다."
                + (reason == null || reason.isBlank() ? "" : " 사유: " + reason);
        send(absence.getInstructorId(), "ABSENCE_REJECTED", "부재가 반려되었습니다", message, "ABSENCE",
                absence.getId());
    }

    private static String period(Absence absence) {
        return TIME.format(absence.getStartAt()) + " ~ " + TIME.format(absence.getEndAt());
    }

    private void send(Long recipientId, String type, String title, String message, String relatedType,
            Long relatedId) {
        notificationRepository.save(Notification.create(recipientId, type, title, message, relatedType, relatedId,
                Instant.now()));
    }
}
