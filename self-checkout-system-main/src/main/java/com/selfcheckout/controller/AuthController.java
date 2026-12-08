
package com.selfcheckout.controller;

import com.selfcheckout.entity.AppUser;
import com.selfcheckout.service.AppUserService;
import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;

import java.security.SecureRandom;

@Controller
public class AuthController {

    private final AppUserService userService;
    private final SecureRandom random = new SecureRandom();

    public AuthController(AppUserService userService) {
        this.userService = userService;
    }

    // Customer Login Page
    @GetMapping("/login")
    public String loginPage() {
        return "login";
    }

    // Smart Bazaar Home Page
    @GetMapping("/home")
    public String homePage(HttpSession session) {

        if (session.getAttribute("userId") == null) {
            return "redirect:/login";
        }

        return "home";
    }

    // Generate Demo OTP
    @PostMapping("/send-otp")
    public String sendOtp(@RequestParam String mobileNumber,
                          HttpSession session,
                          Model model) {

        String mobile = normalizeMobile(mobileNumber);

        if (!mobile.matches("[6-9]\\d{9}")) {
            model.addAttribute("error",
                    "Enter a valid 10-digit Indian mobile number.");
            return "login";
        }

        AppUser user = userService.findByMobileNumber(mobile);

        if (user == null) {
            model.addAttribute("error",
                    "Mobile number not registered. Please create an account.");
            return "login";
        }

        String otp = String.valueOf(
                100000 + random.nextInt(900000));

        session.setAttribute("demoOtp", otp);
        session.setAttribute("otpMobile", mobile);
        session.setAttribute("otpExpiry",
                System.currentTimeMillis() + 5 * 60 * 1000);
        session.setAttribute("otpAttempts", 0);

        model.addAttribute("mobileNumber", mobile);
        model.addAttribute("demoOtp", otp);

        return "login";
    }

    // Verify OTP
    @PostMapping("/verify-otp")
    public String verifyOtp(@RequestParam String mobileNumber,
                            @RequestParam String otp,
                            HttpSession session,
                            Model model) {

        String mobile = normalizeMobile(mobileNumber);

        String savedOtp =
                (String) session.getAttribute("demoOtp");

        String savedMobile =
                (String) session.getAttribute("otpMobile");

        Long expiry =
                (Long) session.getAttribute("otpExpiry");

        Integer attempts =
                (Integer) session.getAttribute("otpAttempts");

        if (attempts == null) {
            attempts = 0;
        }

        if (savedOtp == null || expiry == null
                || savedMobile == null
                || !savedMobile.equals(mobile)
                || System.currentTimeMillis() > expiry) {

            clearOtp(session);

            model.addAttribute("error",
                    "OTP expired. Please request a new OTP.");

            return "login";
        }

        if (attempts >= 5) {

            clearOtp(session);

            model.addAttribute("error",
                    "Too many attempts. Please request a new OTP.");

            return "login";
        }

        if (!savedOtp.equals(otp)) {

            attempts++;

            session.setAttribute("otpAttempts", attempts);

            model.addAttribute("mobileNumber", mobile);
            model.addAttribute("demoOtp",
                    session.getAttribute("demoOtp"));

            model.addAttribute("error",
                    "Incorrect OTP. Attempts remaining: "
                            + (5 - attempts));

            return "login";
        }

        AppUser user = userService.findByMobileNumber(mobile);

        if (user == null) {

            clearOtp(session);

            model.addAttribute("error",
                    "Customer account not found. Please register.");

            return "login";
        }

        // Successful Login
        clearOtp(session);

        session.setAttribute("userId", user.getId());
        session.setAttribute("userName", user.getName());

        // Redirect to Smart Bazaar Home Page
        return "redirect:/home";
    }

    // Registration Page
    @GetMapping("/register")
    public String registerPage() {
        return "register";
    }

    // Register Customer
    @PostMapping("/register")
    public String register(@RequestParam String name,
                           @RequestParam String mobileNumber,
                           Model model) {

        String mobile = normalizeMobile(mobileNumber);

        if (name.isBlank()
                || !mobile.matches("[6-9]\\d{9}")) {

            model.addAttribute("error",
                    "Enter your name and a valid 10-digit mobile number.");

            return "register";
        }

        boolean registered = userService.register(
                name.trim(), mobile);

        if (!registered) {

            model.addAttribute("error",
                    "This mobile number is already registered.");

            return "register";
        }

        model.addAttribute("success",
                "Registration successful! Please log in.");

        return "login";
    }

    // Customer Logout
    @PostMapping("/logout")
    public String logout(HttpSession session) {

        session.invalidate();

        return "redirect:/";
    }

    // Normalize Mobile Number
    private String normalizeMobile(String mobile) {

        String number = mobile.replaceAll("[\\s-]", "");

        if (number.startsWith("+91")) {

            number = number.substring(3);

        } else if (number.startsWith("91")
                && number.length() == 12) {

            number = number.substring(2);
        }

        return number;
    }

    // Clear OTP Session Data
    private void clearOtp(HttpSession session) {

        session.removeAttribute("demoOtp");
        session.removeAttribute("otpMobile");
        session.removeAttribute("otpExpiry");
        session.removeAttribute("otpAttempts");
    }
}
