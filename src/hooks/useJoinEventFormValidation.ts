import { useState } from "react";
import { validateContact } from "../utils/contactUtils";
import type { FieldErrors } from "../types";

export interface JoinEventValues {
  playerId?: string | null;
  firstName?: string;
  lastName?: string;
  birthYear?: string;
  email?: string;
  phoneNumber?: string;
}

interface JoinEventValidationOptions {
  /** Casual days: signing up without a Player ID is allowed */
  optionalPlayerId?: boolean;
  /** Skip the email + mobile checks */
  skipContact?: boolean;
}

export const useJoinEventFormValidation = () => {
  const [validationErrors, setValidationErrors] = useState<FieldErrors>({});

  const validate = (values: JoinEventValues, options: JoinEventValidationOptions = {}) => {
    const newErrors: FieldErrors = {};

    // Player ID (optional on casual days)
    if (!values.playerId?.trim() && !options.optionalPlayerId) {
      newErrors.playerId = "Player ID mangler.";
    }

    // First Name
    if (!values.firstName?.trim()) {
      newErrors.firstName = "Fornavnet ditt mangler.";
    }

    // Last Name
    if (!values.lastName?.trim()) {
      newErrors.lastName = "Etternavnet ditt mangler.";
    }

    // Birth Year
    if (!values.birthYear?.trim()) {
      newErrors.birthYear = "Fødselsåret ditt mangler.";
    } else if (values.birthYear?.length !== 4) {
      newErrors.birthYear = "Fødselsåret ditt skal bestå av 4 tall!";
    }

    // Email + mobile (both required)
    if (!options.skipContact) {
      Object.assign(newErrors, validateContact(values));
    }

    setValidationErrors(newErrors);
    return Object.keys(newErrors);
  };

  return { validationErrors, setValidationErrors, validate };
};
