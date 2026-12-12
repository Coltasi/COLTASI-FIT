import { describe, expect, it } from "vitest";
import { parseReply } from "@/lib/chat-reply";

describe("coach chat reply", () => {
  it("reads the reply and the note", () => {
    expect(parseReply('{"reply":"Take it easy.","note":"Sore knee"}')).toEqual({ reply: "Take it easy.", note: "Sore knee" });
  });
  it("saves nothing for a question or a plain-text answer", () => {
    expect(parseReply('{"reply":"Looks fine.","note":null}').note).toBeNull();
    expect(parseReply("Looks fine.")).toEqual({ reply: "Looks fine.", note: null });
  });
});
