ObjC.import("Foundation");

const fourCharacterCode = (text) => [...text].reduce((code, character) => code * 256 + character.charCodeAt(0), 0);

const waitForReply = 3;

const timeoutSeconds = 5;

/**
 * Sends Finder an Apple event that asks for a value and changes nothing. Finder
 * is addressed by its identifier, which needs no lookup of the app first. Runs
 * in `osascript` and returns "answered", or "not answered" and the error code.
 */
function run() {
  const descriptor = $.NSAppleEventDescriptor;
  const finder = descriptor.descriptorWithBundleIdentifier("com.apple.finder");
  const event = descriptor.appleEventWithEventClassEventIDTargetDescriptorReturnIDTransactionID(
    fourCharacterCode("core"), fourCharacterCode("getd"), finder, -1, 0,
  );

  const error = $();
  const reply = event.sendEventWithOptionsTimeoutError(waitForReply, timeoutSeconds, error);
  return reply.isNil() ? `not answered: ${error.code}` : "answered";
}
