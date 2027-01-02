import { ApiError } from "@/lib/server/forms-api";

// Something the assistant can fix itself. It reads the message, so say what is allowed.
export const refuse = (message) => new ApiError("invalid_input", 400, message);
