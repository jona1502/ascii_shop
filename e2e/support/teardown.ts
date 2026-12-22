import { readViolations } from "./violations";

// Also catches what happened between tests, for example during the server start.
export default function teardown() {
  const violations = readViolations();
  if (violations.length)
    throw new Error(
      `Unexpected outgoing requests:\n${violations.join("\n")}`,
    );
}
