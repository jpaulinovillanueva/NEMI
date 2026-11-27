import { describe, it, expect, vi } from 'vitest';

// Mock Supabase
vi.mock('../../src/services/supabase', () => ({
  supabase: {
    auth: {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      getSession: vi.fn(),
      onAuthStateChange: vi.fn()
    }
  }
}));

describe('Authentication - Unit Tests', () => {
  describe('Email Validation', () => {
    it('should validate email format', () => {
      const emails = [
        { email: 'valid@example.com', valid: true },
        { email: 'invalid.email@', valid: false },
        { email: 'no-at-sign.com', valid: false },
        { email: 'user@domain.co.mx', valid: true }
      ];

      emails.forEach(({ email, valid }) => {
        const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        expect(isValid).toBe(valid);
      });
    });
  });

  describe('Phone Validation (Mexico 10 digits)', () => {
    it('should validate Mexican phone format', () => {
      const phones = [
        { phone: '5551234567', valid: true },
        { phone: '555123456', valid: false },
        { phone: '+525551234567', valid: false }, // Con código país
        { phone: '(555)1234567', valid: false }
      ];

      phones.forEach(({ phone, valid }) => {
        const isValid = /^\d{10}$/.test(phone);
        expect(isValid).toBe(valid);
      });
    });
  });

  describe('Password Validation', () => {
    it('should require minimum 8 characters', () => {
      const passwords = [
        { password: 'pass123', valid: false },
        { password: 'password123', valid: true },
        { password: 'P@ssw0rd', valid: true }
      ];

      passwords.forEach(({ password, valid }) => {
        const isValid = password.length >= 8;
        expect(isValid).toBe(valid);
      });
    });
  });
});
