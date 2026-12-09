package com.rha.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.rha.IntegrationTestSupport;
import com.rha.RhaApplication;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.web.context.support.StandardServletEnvironment;

class SecurityConfigurationTest extends IntegrationTestSupport {

    private static final String TEST_KEY = "--JWT_SECRET=configuration-test-only-key-at-least-32-bytes";

    private ConfigurableApplicationContext start(String... settings) {
        var environment = new StandardServletEnvironment();
        var sources = environment.getPropertySources();
        sources.remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        sources.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);

        var args = new ArrayList<>(List.of(
                "--spring.datasource.url=" + POSTGRES.getJdbcUrl(),
                "--spring.datasource.username=" + POSTGRES.getUsername(),
                "--spring.datasource.password=" + POSTGRES.getPassword(),
                "--server.port=0",
                "--rha.lesson.auto-publish.enabled=false",
                "--rha.pass.status-refresh.enabled=false"));
        args.addAll(List.of(settings));
        return new SpringApplicationBuilder(RhaApplication.class)
                .environment(environment)
                .web(WebApplicationType.SERVLET)
                .initializers(context -> {
                    // A developer's optional .env must not supply the credentials under test.
                    var properties = context.getEnvironment().getPropertySources();
                    properties.stream().map(source -> source.getName())
                            .filter(name -> name.startsWith("Config resource") && name.contains(".env"))
                            .toList().forEach(properties::remove);
                })
                .run(args.toArray(String[]::new));
    }

    @Test
    void 운영_프로필에서_JWT_키가_없으면_기동에_실패한다() {
        assertThatThrownBy(() -> start("--spring.profiles.active=prod", "--MAIL_HOST=mail.invalid",
                "--MAIL_USERNAME=test", "--MAIL_PASSWORD=test", "--MAIL_FROM=test@example.invalid").close())
                .hasStackTraceContaining("Could not resolve placeholder 'JWT_SECRET'");
    }

    @Test
    void 운영_프로필에_SMTP_호스트가_없으면_기동에_실패한다() {
        assertThatThrownBy(() -> start("--spring.profiles.active=prod", TEST_KEY).close())
                .hasStackTraceContaining("Could not resolve placeholder 'MAIL_HOST'");
    }

    @Test
    void 프로필을_지정하지_않으면_local로_기동하고_로그_메일러를_쓴다() {
        try (var context = start()) {
            assertThat(context.getEnvironment().getDefaultProfiles()).containsExactly("local");
            assertThat(context.getBean(EmailVerificationMailer.class)).isInstanceOf(LoggingEmailVerificationMailer.class);
            assertThat(context.getBean(PasswordResetMailer.class)).isInstanceOf(LoggingPasswordResetMailer.class);
        }
    }
}
