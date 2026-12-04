import { describe, expect, it } from "vitest";
import {
  buildStaffCredentialsCsv,
  buildStaffImportTemplate,
  generateStaffPassword,
  parseDelimited,
  parseStaffImport,
  readBulkCreateRowErrors,
} from "~/utils/staffImport";

const options = {
  knownRoles: ["admin", "member", "doctor", "nurse", "registration"],
  defaultRoles: ["member"],
  generatePassword: () => "Generated-Pass-1",
};
const parse = (text: string) => parseStaffImport(text, options);

describe("parseDelimited", () => {
  it("reads quoted cells with delimiters, quotes and line breaks", () => {
    expect(parseDelimited('a,"b,1","say ""hi""","two\nlines"\r\n\r\nc,d', ",")).toEqual([
      ["a", "b,1", 'say "hi"', "two\nlines"],
      ["c", "d"],
    ]);
  });
});

describe("parseStaffImport", () => {
  it("reads rows without a header in the fixed column order", () => {
    const { rows, error } = parse("sokha, Sokha N, sokha@example.org, hunter2hunter2, nurse;doctor, Khmer; Night shift");
    expect(error).toBeNull();
    expect(rows).toEqual([
      {
        line: 1,
        userName: "sokha",
        nickname: "Sokha N",
        email: "sokha@example.org",
        password: "hunter2hunter2",
        passwordGenerated: false,
        roles: ["nurse", "doctor"],
        tags: ["Khmer", "Night shift"],
        errors: [],
      },
    ]);
  });

  it("maps columns by header, in any order, and skips blank lines", () => {
    const { rows } = parse("Role,Display Name,Username\n\nDoctor,Dr Dara,dara\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ line: 2, userName: "dara", nickname: "Dr Dara", roles: ["doctor"] });
  });

  it("reads tab-separated text pasted from a spreadsheet", () => {
    const { rows } = parse("username\temail\nvuthy\tvuthy@example.org");
    expect(rows[0]).toMatchObject({ userName: "vuthy", email: "vuthy@example.org", errors: [] });
  });

  it("fills in default roles and a generated password", () => {
    const { rows } = parse("dara");
    expect(rows[0]).toMatchObject({
      roles: ["member"],
      password: "Generated-Pass-1",
      passwordGenerated: true,
      errors: [],
    });
  });

  it("reports problems per row", () => {
    const { rows } = parse(
      ["dara,,not-an-email,short,wizard", ",No Name", "DARA", "has space", "a,,x@y.org", "b,,X@Y.org"].join("\n"),
    );
    expect(rows.map((x) => x.errors)).toEqual([
      ["Email is not a valid address.", "Password needs at least 8 characters.", 'Unknown role "wizard".'],
      ["Username is missing."],
      ["Same username as line 1."],
      ["Username may use letters, digits and . _ @ + - only."],
      [],
      ["Same email as line 5."],
    ]);
    expect(rows[0]!.roles).toEqual([]);
  });

  it("rejects a header with an unknown column", () => {
    expect(parse("username,phone\ndara,012").error).toContain('Unknown column "phone"');
  });

  it("rejects more than 200 rows", () => {
    const text = Array.from({ length: 201 }, (_, i) => `user${i}`).join("\n");
    expect(parse(text).error).toContain("at most 200");
  });

  it("reads its own template", () => {
    const { rows, error } = parse(buildStaffImportTemplate());
    expect(error).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userName: "sokha.nurse", roles: ["nurse", "registration"], errors: [] });
  });
});

describe("generateStaffPassword", () => {
  it("has every character class and no look-alikes", () => {
    for (let i = 0; i < 50; i++) {
      const password = generateStaffPassword();
      expect(password).toHaveLength(16);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[^A-Za-z0-9]/);
      expect(password).not.toMatch(/[0O1lI]/);
    }
  });
});

describe("buildStaffCredentialsCsv", () => {
  it("quotes cells and neutralises formulas", () => {
    const csv = buildStaffCredentialsCsv([
      { userName: "dara", nickname: "", email: "", password: '=a,"b"', roles: ["doctor", "nurse"] },
    ]);
    expect(csv).toBe('username,display name,email,password,roles\r\ndara,dara,,"\'=a,""b""",doctor;nurse\r\n');
  });
});

describe("readBulkCreateRowErrors", () => {
  it("groups FastEndpoints problem details by row", () => {
    const errors = readBulkCreateRowErrors({
      status: 400,
      data: {
        errors: [
          { name: "users[2]", reason: "Username 'dara' is already taken." },
          { name: "users[2].email", reason: "Bad email." },
          { name: "users[10]", reason: "Too short." },
          { name: "generalErrors", reason: "Other." },
        ],
      },
    });
    expect([...errors]).toEqual([
      [2, ["Username 'dara' is already taken.", "Bad email."]],
      [10, ["Too short."]],
    ]);
  });

  it("is empty for other errors", () => {
    expect(readBulkCreateRowErrors(new Error("offline")).size).toBe(0);
    expect(readBulkCreateRowErrors({ data: { detail: "Nope" } }).size).toBe(0);
  });
});
