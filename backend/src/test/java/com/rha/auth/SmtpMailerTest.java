package com.rha.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.time.Duration;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessagePreparator;

class SmtpMailerTest {

    private final JavaMailSender mailSender = mock(JavaMailSender.class);
    private final SmtpMailer mailer = new SmtpMailer(mailSender, "rha.pilates@gmail.com",
            Duration.ofMinutes(5), Duration.ofMinutes(30), "https://studio.example/");

    @Test
    void 인증_코드를_설정한_발신_주소로_보낸다() {
        mailer.sendCode("member@example.com", "123456");

        SimpleMailMessage message = sentMessage();
        assertThat(message.getFrom()).isEqualTo("rha.pilates@gmail.com");
        assertThat(message.getTo()).containsExactly("member@example.com");
        assertThat(message.getSubject()).isEqualTo("[R.HA] 이메일 인증 코드");
        assertThat(message.getText()).contains("123456", "5분");
    }

    @Test
    void 재설정_메일에_버튼과_텍스트_링크를_담는다() throws Exception {
        mailer.sendResetToken("member@example.com", "prt_reset");
        var preparator = ArgumentCaptor.forClass(MimeMessagePreparator.class);
        verify(mailSender).send(preparator.capture());
        var message = new MimeMessage(Session.getInstance(new Properties()));
        preparator.getValue().prepare(message);
        message.saveChanges();

        assertThat(message.getAllRecipients()[0].toString()).isEqualTo("member@example.com");
        var root = (Multipart) message.getContent();
        var alternatives = (Multipart) root.getBodyPart(0).getContent();
        String link = "https://studio.example/password-reset#token=prt_reset";
        assertThat(alternatives.getBodyPart(0).getContent().toString()).contains(link, "30분");
        assertThat(alternatives.getBodyPart(1).getContent().toString())
                .contains("href=\"" + link + "\"", ">비밀번호 재설정</a>", "30분");
    }

    @Test
    void 초대_메일에서_첫_비밀번호를_바로_설정할_수_있다() {
        mailer.sendInvitationToken("instructor@example.com", "prt_invite");
        SimpleMailMessage message = sentMessage();
        assertThat(message.getTo()).containsExactly("instructor@example.com");
        assertThat(message.getText()).contains("https://studio.example/password-reset#token=prt_invite", "30분");
    }

    private SimpleMailMessage sentMessage() {
        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(captor.capture());
        return captor.getValue();
    }
}
