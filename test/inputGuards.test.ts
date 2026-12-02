import { describe, it, expect } from "vitest";
import { applyRawInputAttributes, RAW_INPUT_PROPS } from "@/lib/inputGuards";

function createMockElement(tagName: string, type?: string, initialAttrs: Record<string, string> = {}, insideAutofill = false) {
  const attrs: Record<string, string> = { ...initialAttrs };
  if (type) attrs["type"] = type;

  return {
    tagName: tagName.toUpperCase(),
    type,
    getAttribute(name: string) {
      return attrs[name] ?? null;
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value;
    },
    hasAttribute(name: string) {
      return name in attrs;
    },
    closest(selector: string) {
      return insideAutofill && selector === "[data-allow-autofill]" ? {} : null;
    },
    attrs,
  };
}

describe("inputGuards (enforce raw keyboard typing)", () => {
  it("exposes standard RAW_INPUT_PROPS", () => {
    expect(RAW_INPUT_PROPS.autoComplete).toBe("off");
    expect(RAW_INPUT_PROPS.autoCorrect).toBe("off");
    expect(RAW_INPUT_PROPS.autoCapitalize).toBe("off");
    expect(RAW_INPUT_PROPS.spellCheck).toBe(false);
    expect(RAW_INPUT_PROPS["data-gramm"]).toBe("false");
    expect(RAW_INPUT_PROPS["data-lpignore"]).toBe("true");
    expect(RAW_INPUT_PROPS["data-1p-ignore"]).toBe("true");
    expect(RAW_INPUT_PROPS["data-form-type"]).toBe("other");
  });

  it("applies raw input attributes to text input", () => {
    const input = createMockElement("input", "text");
    applyRawInputAttributes(input);

    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("autocorrect")).toBe("off");
    expect(input.getAttribute("autocapitalize")).toBe("off");
    expect(input.getAttribute("spellcheck")).toBe("false");
    expect(input.getAttribute("data-gramm")).toBe("false");
    expect(input.getAttribute("data-enable-grammarly")).toBe("false");
    expect(input.getAttribute("data-lpignore")).toBe("true");
    expect(input.getAttribute("data-1p-ignore")).toBe("true");
    expect(input.getAttribute("data-form-type")).toBe("other");
  });

  it("applies raw input attributes to textarea", () => {
    const textarea = createMockElement("textarea");
    applyRawInputAttributes(textarea);

    expect(textarea.getAttribute("autocomplete")).toBe("off");
    expect(textarea.getAttribute("autocorrect")).toBe("off");
    expect(textarea.getAttribute("autocapitalize")).toBe("off");
    expect(textarea.getAttribute("spellcheck")).toBe("false");
    expect(textarea.getAttribute("data-gramm")).toBe("false");
    expect(textarea.getAttribute("data-enable-grammarly")).toBe("false");
    expect(textarea.getAttribute("data-lpignore")).toBe("true");
    expect(textarea.getAttribute("data-1p-ignore")).toBe("true");
    expect(textarea.getAttribute("data-form-type")).toBe("other");
  });

  it("does not apply text attributes to checkbox or file input", () => {
    const checkbox = createMockElement("input", "checkbox");
    applyRawInputAttributes(checkbox);

    expect(checkbox.hasAttribute("autocomplete")).toBe(false);
    expect(checkbox.hasAttribute("autocorrect")).toBe(false);

    const file = createMockElement("input", "file");
    applyRawInputAttributes(file);

    expect(file.hasAttribute("autocomplete")).toBe(false);
  });

  it("applies autocomplete='off' to forms", () => {
    const form = createMockElement("form");
    applyRawInputAttributes(form);

    expect(form.getAttribute("autocomplete")).toBe("off");
  });

  it("allows password managers inside [data-allow-autofill] login forms while still guarding API key password inputs", () => {
    const loginForm = createMockElement("form", undefined, { "data-allow-autofill": "" });
    applyRawInputAttributes(loginForm);
    expect(loginForm.hasAttribute("autocomplete")).toBe(false);

    const email = createMockElement("input", "email", { autocomplete: "email" }, true);
    applyRawInputAttributes(email);
    expect(email.getAttribute("autocomplete")).toBe("email");
    expect(email.hasAttribute("data-lpignore")).toBe(false);
    expect(email.hasAttribute("data-1p-ignore")).toBe(false);

    const password = createMockElement("input", "password", { autocomplete: "current-password" }, true);
    applyRawInputAttributes(password);
    expect(password.getAttribute("autocomplete")).toBe("current-password");
    expect(password.hasAttribute("data-lpignore")).toBe(false);

    // Non-autofill password inputs (e.g. Gemini API key in settings) remain guarded
    const apiKeyInput = createMockElement("input", "password", {}, false);
    applyRawInputAttributes(apiKeyInput);
    expect(apiKeyInput.getAttribute("autocomplete")).toBe("off");
    expect(apiKeyInput.getAttribute("data-lpignore")).toBe("true");
    expect(apiKeyInput.getAttribute("data-1p-ignore")).toBe("true");
  });
});
