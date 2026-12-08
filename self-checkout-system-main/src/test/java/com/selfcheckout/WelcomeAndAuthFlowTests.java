package com.selfcheckout;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class WelcomeAndAuthFlowTests {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void welcomePageRendersAtRootWithNavbarAndFeatureBarOnly() throws Exception {
        MvcResult result = mockMvc.perform(get("/"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Welcome to")))
                .andExpect(content().string(containsString("Scan &amp; Go – Self-Checkout System")))
                .andExpect(content().string(containsString("href=\"/login\"")))
                .andExpect(content().string(containsString("href=\"/register\"")))
                .andExpect(content().string(containsString("Scan Products")))
                .andExpect(content().string(containsString("Add to Cart")))
                .andExpect(content().string(containsString("Secure Payment")))
                .andExpect(content().string(containsString("Get Receipt")))
                .andExpect(content().string(containsString("id=\"about\"")))
                .andExpect(content().string(containsString("/css/welcome.css")))
                .andReturn();

        mockMvc.perform(get("/css/welcome.css"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("/images/welcome-bg.jpg")));

        mockMvc.perform(get("/images/welcome-bg.jpg"))
                .andExpect(status().isOk());

        String html = result.getResponse().getContentAsString();
        int panelStart = html.indexOf("class=\"sb-hero-panel\"");
        int panelEnd = html.indexOf("class=\"sb-hero-dots\"");
        assertTrue(panelStart > 0 && panelEnd > panelStart);
        String heroPanel = html.substring(panelStart, panelEnd);
        assertFalse(heroPanel.contains("/login"), "Central hero panel must not contain Login button");
        assertFalse(heroPanel.contains("/register"), "Central hero panel must not contain Register button");
    }

    @Test
    void protectedRoutesRequireAuthentication() throws Exception {
        for (String route : new String[]{"/home", "/checkout", "/virtual-store", "/meal-planner"}) {
            mockMvc.perform(get(route))
                    .andExpect(status().is3xxRedirection())
                    .andExpect(redirectedUrl("/login"));
        }
    }

    @Test
    void completeRegisterLoginOtpHomeAndLogoutFlow() throws Exception {
        String testMobile = "9876501234";

        // 1. Open register page (fresh grocery corner theme + Go Back -> /login)
        mockMvc.perform(get("/register"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("/css/register.css")))
                .andExpect(content().string(containsString("register-corner-groceries")))
                .andExpect(content().string(not(containsString("floating-groceries"))))
                .andExpect(content().string(containsString("href=\"/login\"")))
                .andExpect(content().string(containsString("Go Back")))
                .andExpect(content().string(containsString("CREATE ACCOUNT")));

        // 2. Register new customer
        mockMvc.perform(post("/register")
                        .param("name", "Welcome Flow Test")
                        .param("mobileNumber", testMobile))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Registration successful! Please log in.")));

        // 3. Duplicate registration rejected
        mockMvc.perform(post("/register")
                        .param("name", "Welcome Flow Duplicate")
                        .param("mobileNumber", testMobile))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("already registered")));

        // 4. Open login page (uses floating grocery theme + Go Back -> /)
        mockMvc.perform(get("/login"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("/css/login.css")))
                .andExpect(content().string(containsString("floating-groceries")))
                .andExpect(content().string(containsString("href=\"/\"")))
                .andExpect(content().string(containsString("Go Back")))
                .andExpect(content().string(containsString("Enter 10-digit mobile number")))
                .andExpect(content().string(containsString("SEND OTP")));

        // 5. Send OTP
        MockHttpSession session = new MockHttpSession();
        MvcResult otpResult = mockMvc.perform(post("/send-otp")
                        .param("mobileNumber", testMobile)
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("DEMO OTP")))
                .andExpect(content().string(containsString("VERIFY OTP")))
                .andReturn();

        String demoOtp = (String) session.getAttribute("demoOtp");
        assertNotNull(demoOtp);
        assertEquals(6, demoOtp.length());
        assertTrue(otpResult.getResponse().getContentAsString().contains(demoOtp));

        // 6. Wrong OTP decrements attempts and does not authenticate
        mockMvc.perform(post("/verify-otp")
                        .param("mobileNumber", testMobile)
                        .param("otp", "000000")
                        .session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Attempts remaining: 4")));
        assertNull(session.getAttribute("userId"));

        // 7. Correct OTP authenticates and redirects to /home
        mockMvc.perform(post("/verify-otp")
                        .param("mobileNumber", testMobile)
                        .param("otp", demoOtp)
                        .session(session))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("/home"));
        assertNotNull(session.getAttribute("userId"));

        // 8. Access /home while authenticated + verify Login floating grocery background, removed hero elements, and Go Back links
        mockMvc.perform(get("/home").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("/css/login.css")))
                .andExpect(content().string(containsString("floating-groceries")))
                .andExpect(content().string(containsString("/css/home.css")))
                .andExpect(content().string(containsString("Welcome Flow Test")))
                .andExpect(content().string(containsString("Welcome to Smart Bazaar")))
                .andExpect(content().string(containsString("Your smarter way to shop, plan, and checkout.")))
                .andExpect(content().string(not(containsString("Self-Service Shopping Kiosk"))))
                .andExpect(content().string(not(containsString("Start Scan &amp; Go"))))
                .andExpect(content().string(not(containsString(">Plan a Meal<"))))
                .andExpect(content().string(containsString("PLAN A MEAL")))
                .andExpect(content().string(containsString("SCAN & GO")))
                .andExpect(content().string(containsString("3D SUPERMARKET")))
                .andExpect(content().string(containsString("How It Works")))
                .andExpect(content().string(containsString("Go Back")));

        mockMvc.perform(get("/meal-planner").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("meal-planner-page")))
                .andExpect(content().string(containsString("kitchen-backdrop")))
                .andExpect(content().string(containsString("href=\"/home\"")))
                .andExpect(content().string(containsString("Go Back")));

        mockMvc.perform(get("/checkout").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("scan-go-page")))
                .andExpect(content().string(containsString("btn-sb-scan")))
                .andExpect(content().string(containsString("href=\"/home\"")))
                .andExpect(content().string(containsString("Go Back")));

        mockMvc.perform(get("/virtual-store").session(session))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("href=\"/home\"")))
                .andExpect(content().string(containsString("Go Back")));

        // Welcome root must not display a redundant Go Back button
        mockMvc.perform(get("/"))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("Go Back"))));

        // 9. Logout redirects back to welcome page and invalidates session
        mockMvc.perform(post("/logout").session(session))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("/"));
        assertTrue(session.isInvalid());
    }
}
