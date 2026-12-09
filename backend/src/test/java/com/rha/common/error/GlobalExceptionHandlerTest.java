package com.rha.common.error;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

// 예외 처리만 검증한다. 인증은 MyProfileTest 등 통합 테스트에서 다룬다.
@WebMvcTest(ErrorTestController.class)
@AutoConfigureMockMvc(addFilters = false)
class GlobalExceptionHandlerTest {

    @Autowired
    MockMvc mockMvc;

    @Test
    void ApiException은_에러코드의_상태와_code_timestamp를_담은_problem_json으로_응답한다() throws Exception {
        mockMvc.perform(get("/test-errors/api-exception"))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.code").value("EMAIL_ALREADY_EXISTS"))
                .andExpect(jsonPath("$.detail").value("이미 가입된 이메일입니다."))
                .andExpect(jsonPath("$.instance").value("/test-errors/api-exception"))
                .andExpect(jsonPath("$.timestamp").isString());
    }

    @Test
    void 요청_검증에_실패하면_INVALID_INPUT과_invalidParams를_응답한다() throws Exception {
        mockMvc.perform(post("/test-errors/validation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"\",\"email\":\"not-an-email\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.timestamp").isString())
                .andExpect(jsonPath("$.invalidParams.length()").value(2))
                .andExpect(jsonPath("$.invalidParams[?(@.field == 'name')].reason").isNotEmpty())
                .andExpect(jsonPath("$.invalidParams[?(@.field == 'email')].reason").isNotEmpty());
    }

    @Test
    void 요청_본문을_읽을_수_없으면_INVALID_INPUT을_응답한다() throws Exception {
        mockMvc.perform(post("/test-errors/validation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.timestamp").isString());
    }

    @Test
    void 없는_주소는_NOT_FOUND와_code_timestamp를_응답한다() throws Exception {
        mockMvc.perform(get("/test-errors/nope"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.detail").value("요청한 리소스를 찾을 수 없습니다."))
                .andExpect(jsonPath("$.instance").value("/test-errors/nope"))
                .andExpect(jsonPath("$.timestamp").isString());
    }

    @Test
    void 지원하지_않는_메서드는_METHOD_NOT_ALLOWED를_응답한다() throws Exception {
        mockMvc.perform(delete("/test-errors/validation"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"))
                .andExpect(jsonPath("$.detail").value("지원하지 않는 HTTP 메서드입니다."))
                .andExpect(jsonPath("$.timestamp").isString());
    }

    @Test
    void 지원하지_않는_요청_본문_형식은_UNSUPPORTED_MEDIA_TYPE을_응답한다() throws Exception {
        mockMvc.perform(post("/test-errors/validation")
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("x"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"))
                .andExpect(jsonPath("$.detail").value("지원하지 않는 요청 본문 형식입니다."))
                .andExpect(jsonPath("$.timestamp").isString());
    }

    @Test
    void 지원하지_않는_응답_형식_요청은_NOT_ACCEPTABLE을_응답한다() throws Exception {
        mockMvc.perform(get("/test-errors/ok").accept(MediaType.APPLICATION_XML))
                .andExpect(status().isNotAcceptable())
                .andExpect(jsonPath("$.code").value("NOT_ACCEPTABLE"))
                .andExpect(jsonPath("$.detail").value("지원하지 않는 응답 형식입니다."))
                .andExpect(jsonPath("$.timestamp").isString());
    }

    @Test
    void 예상하지_못한_예외는_내부_정보_없이_INTERNAL_SERVER_ERROR를_응답한다() throws Exception {
        mockMvc.perform(get("/test-errors/boom"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.code").value("INTERNAL_SERVER_ERROR"))
                .andExpect(jsonPath("$.detail").value("서버 내부 오류가 발생했습니다."))
                .andExpect(jsonPath("$.instance").value("/test-errors/boom"))
                .andExpect(jsonPath("$.timestamp").isString());
    }
}
