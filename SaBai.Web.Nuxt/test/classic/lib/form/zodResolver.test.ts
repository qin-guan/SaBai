import { describe, expect, it } from "vitest";
import { z } from "zod";
import { zodResolver } from "~/classic/lib/form";

/* eslint-disable @typescript-eslint/no-explicit-any */

const options = (overrides: Record<string, unknown> = {}) =>
  ({ fields: {}, names: [], shouldUseNativeValidation: false, ...overrides }) as any;

describe("zodResolver", () => {
  const schema = z
    .object({
      name: z.string().min(1, "Name required"),
      age: z.coerce.number().int("Whole years").min(0, "Not negative"),
      email: z.string().min(3, "Too short").email("Not an email"),
      address: z.object({ postal: z.string().regex(/^\d{6}$/, "6 digits") }),
      tags: z.array(z.string().min(1, "Empty tag")).max(2, "Too many"),
      a: z.string(),
      b: z.string(),
    })
    .refine((v) => v.a === v.b, { message: "Must match", path: ["b"] });

  const valid = {
    name: "Ann",
    age: "41",
    email: "ann@example.org",
    address: { postal: "123456" },
    tags: ["x"],
    a: "1",
    b: "1",
  };

  it("returns the parsed (transformed) values and no errors", async () => {
    const result = await zodResolver(schema)(valid as any, undefined, options());
    expect(result.errors).toEqual({});
    expect(result.values).toEqual({ ...valid, age: 41 });
  });

  it("returns the raw values when asked to", async () => {
    const result = await zodResolver(schema, undefined, { raw: true })(valid as any, undefined, options());
    expect(result.values).toEqual(valid);
  });

  it("nests errors by path, with zod's issue code as type and the first message per field", async () => {
    const result = await zodResolver(schema)(
      { ...valid, name: "", email: "x", address: { postal: "12" }, tags: ["ok", ""], b: "2" } as any,
      undefined,
      options(),
    );
    expect(result.values).toEqual({});
    expect(result.errors).toEqual({
      name: { message: "Name required", type: "too_small" },
      email: { message: "Too short", type: "too_small" },
      address: { postal: { message: "6 digits", type: "invalid_format" } },
      tags: [undefined, { message: "Empty tag", type: "too_small" }],
      b: { message: "Must match", type: "custom" },
    });
    expect(Array.isArray(result.errors.tags)).toBe(true);
  });

  it("puts an error on an array itself under `root` when it is a field array", async () => {
    const data = { ...valid, tags: ["a", "b", "c"] } as any;
    const plain = await zodResolver(schema)(data, undefined, options());
    expect(plain.errors.tags).toEqual({ message: "Too many", type: "too_big" });
    const asFieldArray = await zodResolver(schema)(data, undefined, options({ names: ["tags.0", "tags.1", "tags.2"] }));
    expect((asFieldArray.errors.tags as any).root).toEqual({ message: "Too many", type: "too_big" });
  });

  it("collects every issue of a field with criteriaMode all", async () => {
    const result = await zodResolver(schema)(
      { ...valid, email: "x" } as any,
      undefined,
      options({ criteriaMode: "all" }),
    );
    expect(result.errors.email).toEqual({
      message: "Too short",
      type: "too_small",
      types: { too_small: "Too short", invalid_format: "Not an email" },
    });
  });

  it("attaches the field's ref so the form can focus it", async () => {
    const ref = { name: "name" };
    const result = await zodResolver(schema)(
      { ...valid, name: "" } as any,
      undefined,
      options({ fields: { name: { ref, name: "name" } } }),
    );
    expect((result.errors.name as any).ref).toBe(ref);
  });

  it("validates synchronously in sync mode and rethrows what is not a zod error", async () => {
    const sync = await zodResolver(z.object({ n: z.number() }), undefined, { mode: "sync" })(
      { n: "x" } as any,
      undefined,
      options(),
    );
    expect(sync.errors.n).toMatchObject({ type: "invalid_type" });
    const throwing = z.object({ n: z.number() }).refine(() => {
      throw new Error("boom");
    });
    await expect(zodResolver(throwing)({ n: 1 } as any, undefined, options())).rejects.toThrow("boom");
  });
});
