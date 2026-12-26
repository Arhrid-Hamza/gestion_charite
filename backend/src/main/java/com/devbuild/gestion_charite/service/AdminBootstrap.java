package com.devbuild.gestion_charite.service;

import java.util.Locale;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import com.devbuild.gestion_charite.entity.User;
import com.devbuild.gestion_charite.entity.enums.Role;
import com.devbuild.gestion_charite.repository.UserRepository;

@Component
public class AdminBootstrap implements CommandLineRunner {

	private final UserRepository userRepository;
	private final MongoSequenceService mongoSequenceService;
	private final PasswordHashService passwordHashService;
	private final String email;
	private final String password;
	private final String fullName;

	public AdminBootstrap(
			UserRepository userRepository,
			MongoSequenceService mongoSequenceService,
			PasswordHashService passwordHashService,
			@Value("${app.admin.email:}") String email,
			@Value("${app.admin.password:}") String password,
			@Value("${app.admin.full-name:Super Administrateur}") String fullName) {
		this.userRepository = userRepository;
		this.mongoSequenceService = mongoSequenceService;
		this.passwordHashService = passwordHashService;
		this.email = email;
		this.password = password;
		this.fullName = fullName;
	}

	@Override
	public void run(String... args) {
		boolean hasEmail = email != null && !email.isBlank();
		boolean hasPassword = password != null && !password.isBlank();
		if (!hasEmail && !hasPassword) {
			return;
		}
		if (!hasEmail || !hasPassword) {
			throw new IllegalStateException("ADMIN_EMAIL et ADMIN_PASSWORD doivent etre configures ensemble");
		}
		if (password.length() < 12) {
			throw new IllegalStateException("ADMIN_PASSWORD doit contenir au moins 12 caracteres");
		}

		String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
		User user = userRepository.findByEmail(normalizedEmail).orElseGet(() -> {
			User created = new User();
			created.setId(mongoSequenceService.nextId("users"));
			created.setEmail(normalizedEmail);
			created.setPreferredLanguage("fr");
			return created;
		});
		if (user.getRole() != null && user.getRole() != Role.SUPER_ADMIN) {
			throw new IllegalStateException("ADMIN_EMAIL est deja utilise par un compte non administrateur");
		}

		user.setFullName(fullName == null || fullName.isBlank() ? "Super Administrateur" : fullName.trim());
		user.setEmail(normalizedEmail);
		user.setPasswordHash(passwordHashService.encode(password));
		user.setRole(Role.SUPER_ADMIN);
		userRepository.save(user);
	}
}
