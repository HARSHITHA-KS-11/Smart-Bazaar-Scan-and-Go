
package com.selfcheckout.service;

import com.selfcheckout.entity.AppUser;
import com.selfcheckout.repository.AppUserRepository;
import org.springframework.stereotype.Service;

@Service
public class AppUserService {

    private final AppUserRepository repository;

    public AppUserService(AppUserRepository repository) {
        this.repository = repository;
    }

    public boolean register(String name, String mobileNumber) {

        if (repository.existsByMobileNumber(mobileNumber)) {
            return false;
        }

        AppUser user = new AppUser();
        user.setName(name);
        user.setMobileNumber(mobileNumber);

        repository.save(user);
        return true;
    }

    public AppUser findByMobileNumber(String mobileNumber) {
        return repository.findByMobileNumber(mobileNumber)
                .orElse(null);
    }
}
