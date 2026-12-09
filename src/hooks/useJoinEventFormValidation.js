import { useState } from "react";
import { validateContact } from "../utils/contactUtils";

export const useJoinEventFormValidation = () => {
  const [validationErrors, setValidationErrors] = useState({});

  const validate = (values, options = {}) => {
    let newErrors = {};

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
