import { useState } from "react";
import { validateContact } from "../services/contacts";
import type { FieldErrors } from "../types";

export interface RegisterFormData {
  firstName: string;
  lastName: string;
  playerId: string;
  birthYear: string;
  email: string;
  phoneNumber: string;
  password: string;
  confirmPassword: string;
}

export type RegisterErrors = FieldErrors<keyof RegisterFormData>;

export const useRegisterValidation = () => {
  const [validationErrors, setValidationErrors] = useState<RegisterErrors>({});

  /** requirePassword: false for Google accounts, which have no password here */
  const validate = (
    formData: RegisterFormData,
    { requirePassword = true }: { requirePassword?: boolean } = {},
  ) => {
    const errors: RegisterErrors = {};

    if (!formData.firstName.trim()) {
      errors.firstName = "Fornavn er påkrevd";
    }

    if (!formData.lastName.trim()) {
      errors.lastName = "Etternavn er påkrevd";
    }

    if (!formData.playerId.trim()) {
      errors.playerId = "Player ID er påkrevd";
    } else if (!/^\d+$/.test(formData.playerId.trim())) {
      errors.playerId = "Player ID må kun inneholde tall";
    }

    if (!formData.birthYear.trim()) {
      errors.birthYear = "Fødselsår er påkrevd";
    } else if (!/^\d{4}$/.test(formData.birthYear.trim())) {
      errors.birthYear = "Fødselsår må være et 4-sifret årstall";
    }

    Object.assign(errors, validateContact(formData));

    if (!requirePassword) {
      // Skip both password checks
    } else if (!formData.password) {
      errors.password = "Passord er påkrevd";
    } else if (formData.password.length < 6) {
      errors.password = "Passordet må være minst 6 tegn";
    } else if (!/[A-Z]/.test(formData.password)) {
      errors.password = "Passordet må inneholde minst én stor bokstav";
    } else if (!/[a-z]/.test(formData.password)) {
      errors.password = "Passordet må inneholde minst én liten bokstav";
    } else if (!/[^A-Za-z0-9]/.test(formData.password)) {
      errors.password = "Passordet må inneholde minst ett spesialtegn";
    }

    if (!requirePassword) {
      // Google accounts: nothing to confirm
    } else if (!formData.confirmPassword) {
      errors.confirmPassword = "Bekreft passordet";
    } else if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = "Passordene stemmer ikke overens";
    }

    setValidationErrors(errors);
    return errors;
  };

  return { validationErrors, setValidationErrors, validate };
};
