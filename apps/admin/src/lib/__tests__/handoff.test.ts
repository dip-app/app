import { describe, expect, it } from "vitest";
import { readHandoffToken } from "../handoff";

const TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXBhcnQ_-";

describe("readHandoffToken", () => {
  it("reads the token from the fragment, with or without the leading #", () => {
    expect(readHandoffToken(`#id_token=${TOKEN}`)).toBe(TOKEN);
    expect(readHandoffToken(`id_token=${TOKEN}`)).toBe(TOKEN);
    expect(readHandoffToken(`#other=1&id_token=${TOKEN}`)).toBe(TOKEN);
  });

  it("returns null when there is no token", () => {
    expect(readHandoffToken("")).toBeNull();
    expect(readHandoffToken("#")).toBeNull();
    expect(readHandoffToken("#access_token=abc")).toBeNull();
    expect(readHandoffToken("#id_token=")).toBeNull();
  });

  it("refuses values that are not a compact JWT", () => {
    expect(readHandoffToken("#id_token=not-a-jwt")).toBeNull();
    expect(readHandoffToken("#id_token=a.b")).toBeNull();
    expect(readHandoffToken("#id_token=a.b.c.d")).toBeNull();
    expect(readHandoffToken("#id_token=a.b%20c.d")).toBeNull();
    expect(readHandoffToken(`#id_token=<script>.${TOKEN}`)).toBeNull();
  });

  it("refuses an oversized token", () => {
    const huge = `${"a".repeat(5000)}.${"b".repeat(5000)}.c`;
    expect(readHandoffToken(`#id_token=${huge}`)).toBeNull();
  });
});
