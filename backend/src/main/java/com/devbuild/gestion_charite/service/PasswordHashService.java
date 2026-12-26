package com.devbuild.gestion_charite.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class PasswordHashService {

	private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);

	public String encode(String rawPassword) {
		if (rawPassword == null || rawPassword.isBlank()) {
			throw new IllegalArgumentException("Le mot de passe ne peut pas etre vide");
		}
		return encoder.encode(rawPassword);
	}

	public boolean matches(String rawPassword, String storedHash) {
		if (rawPassword == null || storedHash == null || storedHash.isBlank()) {
			return false;
		}
		if (storedHash.startsWith("$2a$") || storedHash.startsWith("$2b$") || storedHash.startsWith("$2y$")) {
			return encoder.matches(rawPassword, storedHash);
		}
		return MessageDigest.isEqual(legacyHash(rawPassword).getBytes(StandardCharsets.UTF_8), storedHash.getBytes(StandardCharsets.UTF_8));
	}

	public boolean isLegacyHash(String storedHash) {
		return storedHash != null && !storedHash.startsWith("$2a$")
				&& !storedHash.startsWith("$2b$") && !storedHash.startsWith("$2y$");
	}

	private String legacyHash(String rawPassword) {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			return Base64.getEncoder().encodeToString(digest.digest(rawPassword.getBytes(StandardCharsets.UTF_8)));
		} catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("SHA-256 indisponible", ex);
		}
	}
}
